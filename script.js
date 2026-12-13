import { createClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

const ui = {
  login: document.querySelector('#loginScreen'),
  hub: document.querySelector('#hub'),
  google: document.querySelector('#googleSignIn'),
  signOut: document.querySelector('#signOutButton'),
  userLabel: document.querySelector('#userLabel'),
  reviewForm: document.querySelector('#reviewForm'),
  uploadForm: document.querySelector('#uploadForm'),
  feedList: document.querySelector('#feedList'),
  feedSearch: document.querySelector('#feedSearch'),
  feedCount: document.querySelector('#feedCount'),
  toast: document.querySelector('#toast'),
  adminButton: document.querySelector('#adminButton'),
  adminDialog: document.querySelector('#adminDialog'),
  adminForm: document.querySelector('#adminForm'),
};

const isConfigured = !SUPABASE_URL.includes('YOUR_PROJECT_ID') &&
  !SUPABASE_ANON_KEY.includes('YOUR_SUPABASE');
const supabase = createClient(
  isConfigured ? SUPABASE_URL : 'https://example.supabase.co',
  isConfigured ? SUPABASE_ANON_KEY : 'not-configured',
);
let currentUser = null;
let posts = [];
let adminPassword = null;
let toastTimer;

function showToast(message) {
  ui.toast.textContent = message;
  ui.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ui.toast.classList.remove('show'), 3500);
}

function setBusy(form, busy) {
  const submit = form.querySelector('[type="submit"]');
  submit.disabled = busy;
  submit.classList.toggle('is-loading', busy);
}

function displayName(user) {
  return user.user_metadata?.full_name || user.user_metadata?.name || user.email || 'Community member';
}

function setSignedIn(user) {
  currentUser = user;
  ui.login.classList.toggle('hidden', Boolean(user));
  ui.hub.classList.toggle('hidden', !user);
  ui.signOut.classList.toggle('hidden', !user);
  ui.adminButton.classList.toggle('hidden', !user);
  ui.userLabel.textContent = user ? displayName(user) : '';
  if (user) loadFeed();
  else {
    posts = [];
    adminPassword = null;
  }
}

function makeElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function formatDate(timestamp) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(timestamp));
}

function makePostCard(post) {
  const card = makeElement('article', `post-card ${post.kind === 'upload' ? 'art-post' : 'review-post'}`);
  const top = makeElement('div', 'post-topline');
  const identity = makeElement('div', 'post-identity');
  const avatar = makeElement('span', 'post-avatar', (post.author_name || 'P').slice(0, 1).toUpperCase());
  const author = makeElement('div', 'post-author');
  author.append(makeElement('strong', '', post.author_name || 'Community member'));
  author.append(makeElement('span', '', post.author_email || ''));
  identity.append(avatar, author);
  top.append(identity, makeElement('time', 'post-date', formatDate(post.created_at)));
  card.append(top);

  if (post.kind === 'review') {
    card.append(makeElement('p', 'post-type', 'COMIC REVIEW'));
    card.append(makeElement('h3', 'post-title', post.title));
    const stars = makeElement('p', 'post-rating', `${'★'.repeat(post.rating)}${'☆'.repeat(5 - post.rating)}  ${post.rating}/5`);
    card.append(stars, makeElement('p', 'post-comment', post.comment));
  } else {
    card.append(makeElement('p', 'post-type', 'COMMUNITY UPLOAD'));
    if (post.mime_type?.startsWith('image/')) {
      const image = makeElement('img', 'post-image');
      image.src = post.file_url;
      image.alt = post.caption || post.file_name;
      image.loading = 'lazy';
      image.addEventListener('error', () => image.classList.add('image-unavailable'), { once: true });
      card.append(image);
    } else {
      const download = makeElement('a', 'file-download', `↓  ${post.file_name}`);
      download.href = post.file_url;
      download.target = '_blank';
      download.rel = 'noopener noreferrer';
      card.append(download);
    }
    card.append(makeElement('p', 'post-comment', post.caption));
  }

  if (adminPassword) {
    const remove = makeElement('button', 'moderate-button', 'Remove');
    remove.type = 'button';
    remove.addEventListener('click', () => moderatePost(post));
    card.append(remove);
  }
  return card;
}

function renderFeed() {
  const query = ui.feedSearch.value.trim().toLocaleLowerCase();
  const filtered = posts.filter((post) => {
    const text = post.kind === 'review'
      ? `${post.title} ${post.comment} ${post.author_name}`
      : `${post.caption} ${post.file_name} ${post.author_name}`;
    return text.toLocaleLowerCase().includes(query);
  });
  ui.feedList.replaceChildren();
  ui.feedCount.textContent = `${filtered.length} ${filtered.length === 1 ? 'post' : 'posts'}`;
  if (filtered.length === 0) {
    const empty = makeElement('div', 'empty-card');
    empty.append(makeElement('strong', '', query ? 'No matching posts yet.' : 'The community is just getting started.'));
    empty.append(makeElement('span', '', query ? 'Try another comic or hero name.' : 'Be the first to share a review or a piece of art.'));
    ui.feedList.append(empty);
    return;
  }
  filtered.forEach((post) => ui.feedList.append(makePostCard(post)));
}

async function loadFeed() {
  ui.feedList.replaceChildren(makeElement('div', 'loading-card', 'Loading community posts…'));
  const [reviewsResult, uploadsResult] = await Promise.all([
    supabase.from('reviews').select('*').order('created_at', { ascending: false }),
    supabase.from('uploads').select('*').order('created_at', { ascending: false }),
  ]);
  if (reviewsResult.error || uploadsResult.error) {
    const error = reviewsResult.error || uploadsResult.error;
    ui.feedList.replaceChildren(makeElement('div', 'empty-card', `Could not load posts: ${error.message}`));
    return;
  }
  posts = [
    ...reviewsResult.data.map((post) => ({ ...post, kind: 'review' })),
    ...uploadsResult.data.map((post) => ({
      ...post,
      kind: 'upload',
      file_url: supabase.storage.from('panelverse-art').getPublicUrl(post.storage_path).data.publicUrl,
    })),
  ].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  renderFeed();
}

async function handleGoogleSignIn() {
  ui.google.disabled = true;
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: window.location.origin },
  });
  if (error) {
    ui.google.disabled = false;
    showToast(`Google sign-in failed: ${error.message}`);
  }
}

async function submitReview(event) {
  event.preventDefault();
  if (!currentUser) return;
  const form = event.currentTarget;
  const values = new FormData(form);
  setBusy(form, true);
  const { error } = await supabase.from('reviews').insert({
    user_id: currentUser.id,
    author_name: displayName(currentUser),
    author_email: currentUser.email,
    title: values.get('title').trim(),
    rating: Number(values.get('rating')),
    comment: values.get('comment').trim(),
  });
  setBusy(form, false);
  if (error) {
    showToast(`Could not post review: ${error.message}`);
    return;
  }
  form.reset();
  showToast('Your review is now in the community feed.');
  await loadFeed();
}

async function submitUpload(event) {
  event.preventDefault();
  if (!currentUser) return;
  const form = event.currentTarget;
  const file = form.querySelector('#uploadFile').files[0];
  const caption = form.querySelector('#uploadCaption').value.trim();
  if (!file) return;
  if (file.size > 25 * 1024 * 1024) {
    showToast('That file is over 25 MB. Choose a smaller file.');
    return;
  }
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '-').slice(-120) || 'upload';
  const storagePath = `${currentUser.id}/${crypto.randomUUID()}-${safeName}`;
  setBusy(form, true);
  const { error: storageError } = await supabase.storage.from('panelverse-art').upload(storagePath, file, {
    contentType: file.type || 'application/octet-stream',
    upsert: false,
  });
  if (storageError) {
    setBusy(form, false);
    showToast(`Could not upload file: ${storageError.message}`);
    return;
  }
  const { error: rowError } = await supabase.from('uploads').insert({
    user_id: currentUser.id,
    author_name: displayName(currentUser),
    author_email: currentUser.email,
    caption,
    file_name: file.name,
    mime_type: file.type || 'application/octet-stream',
    storage_path: storagePath,
  });
  if (rowError) {
    const { error: cleanupError } = await supabase.storage.from('panelverse-art').remove([storagePath]);
    setBusy(form, false);
    showToast(cleanupError
      ? `Upload record failed (${rowError.message}); cleanup failed (${cleanupError.message}).`
      : `Upload could not be saved: ${rowError.message}`);
    return;
  }
  setBusy(form, false);
  form.reset();
  showToast('Your upload is now in the community gallery.');
  await loadFeed();
}

async function verifyAdmin(password) {
  const { data, error } = await supabase.functions.invoke('admin-moderation', {
    body: { action: 'unlock', password },
  });
  if (error) throw error;
  if (!data?.ok) throw new Error(data?.error || 'Admin password was not accepted.');
}

async function moderatePost(post) {
  if (!adminPassword) return;
  const label = post.kind === 'review' ? 'review' : 'upload';
  if (!window.confirm(`Permanently remove this ${label}?`)) return;
  const { data, error } = await supabase.functions.invoke('admin-moderation', {
    body: { action: 'delete', password: adminPassword, kind: post.kind, id: post.id },
  });
  if (error || !data?.ok) {
    showToast(`Could not remove post: ${error?.message || data?.error || 'Unknown error'}`);
    return;
  }
  showToast(data.warning || 'Post removed.');
  await loadFeed();
}

ui.google.addEventListener('click', handleGoogleSignIn);
ui.signOut.addEventListener('click', async () => {
  const { error } = await supabase.auth.signOut();
  if (error) showToast(`Could not sign out: ${error.message}`);
});
ui.reviewForm.addEventListener('submit', submitReview);
ui.uploadForm.addEventListener('submit', submitUpload);
ui.feedSearch.addEventListener('input', renderFeed);
ui.adminButton.addEventListener('click', () => ui.adminDialog.showModal());
ui.adminForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const passwordInput = form.querySelector('#adminPassword');
  const password = passwordInput.value;
  setBusy(form, true);
  try {
    await verifyAdmin(password);
    adminPassword = password;
    ui.adminDialog.close();
    passwordInput.value = '';
    showToast('Moderation unlocked for this session.');
    renderFeed();
  } catch (error) {
    showToast(`Admin unlock failed: ${error.message}`);
  } finally {
    setBusy(form, false);
  }
});

if (isConfigured) {
  supabase.auth.onAuthStateChange((_event, session) => setSignedIn(session?.user || null));
  supabase.auth.getSession().then(({ data, error }) => {
    if (error) showToast(`Could not restore sign-in: ${error.message}`);
    setSignedIn(data.session?.user || null);
  });
} else {
  ui.google.disabled = true;
  ui.google.textContent = 'Finish Supabase setup to sign in';
  document.querySelector('.login-note').textContent =
    'Connect your Supabase project first. Follow the setup steps in README.md, then add your project URL and public anon key to config.js.';
  setSignedIn(null);
}
