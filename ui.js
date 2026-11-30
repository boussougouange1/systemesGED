// ============================================
// SystemesGED v7.2 — MODULE : ui.js (CORRIGÉ)
// Responsabilités :
//   - Navigation (switchView, sidebar mobile)
//   - Tableau de bord (renderDashboard, renderActivityList)
//   - Mise à jour UI (updateUI, updateBadges, updateUserDisplay, updateMenuVisibility, updateStorageDisplay)
//   - Notifications, recherche globale
//   - Initialisation DOMContentLoaded
//   - Utilitaires UI (showToast, escapeHtml, formatBytes, formatDate, getFileIcon)
//   - Helpers (getRoleBadgeClass, generateId, handleGlobalSearch)
// ============================================

// Dépendances : auth.js (G, CONFIG)

// ─── Navigation ───
function switchView(viewName) {
  document.querySelectorAll('.view-section').forEach(el => el.classList.remove('active-view'));
  const target = document.getElementById(`view-${viewName}`);
  if (target) target.classList.add('active-view');

  G.currentView = viewName;
  closeMobileSidebar();

  // Synchroniser le active state de tous les boutons sidebar
  document.querySelectorAll('.sidebar-item').forEach(el => {
    el.classList.remove('active');
  });
  document.querySelectorAll(`[data-view="${viewName}"]`).forEach(el => {
    el.classList.add('active');
  });

  const views = {
    dashboard: renderDashboard,
    documents: renderDocuments,
    workflows: renderWorkflows,
    shared: renderShared,
    users: renderUsers,
    tags: renderTags,
    billing: renderBilling,
    settings: renderSettings,
    security: renderSecurity,
    logs: renderSysLogs,
    rbac: renderRBAC,
    analytics: renderAnalytics,
    folders: renderFolders,
    signatures: renderSignatures,
    ai: renderAI,
    automation: renderAutomation,
    integrations: renderIntegrations,
    backups: renderBackups,
    apikeys: renderApiKeys,
    billing2: renderBillingV6,
    auditv6: renderAuditV6,
    'search-adv': renderAdvancedSearch,
    versioning: renderVersioning,
    search: renderSearchV7,
    rbacv7: renderRBACV7,
    'pending-users': renderPendingUsers
  };
  
  if (views[viewName]) {
    const r = views[viewName]();
    if (r instanceof Promise) r.catch(e => console.error('switchView error:', e));
  }
}

function openMobileSidebar() {
  const sidebar = document.getElementById('mobileSidebar');
  const overlay = document.getElementById('sidebarOverlay');
  if (sidebar) sidebar.classList.add('open');
  if (overlay) overlay.classList.add('active');
}

function closeMobileSidebar() {
  const sidebar = document.getElementById('mobileSidebar');
  const overlay = document.getElementById('sidebarOverlay');
  if (sidebar) sidebar.classList.remove('open');
  if (overlay) overlay.classList.remove('active');
}

// ─── Dashboard ───
async function renderDashboard() {
  console.log('🔄 Rendu du tableau de bord...');

  // ── Recharger les données fraîches depuis Supabase ──────────────
  try {
    if (G.supabase && G.currentUser?.companyId) {
      const [docsRes, wfsRes, sharesRes, usersRes, auditRes] = await Promise.all([
        G.supabase.from('documents').select('*').eq('company_id', G.currentUser.companyId).order('created_at', { ascending: false }),
        G.supabase.from('workflows').select('*').eq('company_id', G.currentUser.companyId),
        G.supabase.from('shares').select('*').or(`sender_id.eq.${G.currentUser.id},recipient_email.eq.${G.currentUser.email}`),
        G.supabase.from('profiles').select('*').eq('company_id', G.currentUser.companyId),
        G.supabase.from('audit_logs').select('*').eq('user_id', G.currentUser.id).order('created_at', { ascending: false }).limit(50)
      ]);
      if (!docsRes.error)  G.documents  = docsRes.data  || [];
      if (!wfsRes.error)   G.workflows  = wfsRes.data   || [];
      if (!sharesRes.error) G.shares    = sharesRes.data || [];
      if (!usersRes.error) G.users      = usersRes.data  || [];
      if (!auditRes.error) G.auditLogs  = auditRes.data  || [];
    }
  } catch (err) {
    console.warn('renderDashboard: rechargement partiel échoué', err);
  }

  const totalDocs        = G.documents.filter(d => !d.is_deleted).length;
  const activeWorkflows  = G.workflows.filter(w => ['pending', 'in_review'].includes(w.status)).length;
  const sharedCount      = G.shares.filter(s => s.status === 'active').length;
  const userCount        = G.users.length;
  const totalViews       = G.documents.reduce((sum, d) => sum + (d.views || 0), 0);
  const today            = new Date().toDateString();
  const activeUsers      = new Set(
    G.auditLogs.filter(l => l.action === 'login' && new Date(l.created_at).toDateString() === today).map(l => l.user_id)
  ).size;

  // Mise à jour des compteurs
  const set = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  set('totalDocs',           totalDocs);
  set('dashWorkflowCount',   activeWorkflows);
  set('sharedCount',         sharedCount);
  set('dashUserCount',       userCount);
  set('dashTotalViews',      totalViews);
  set('dashActiveUsers',     activeUsers || userCount);

  updateBadges();
  updateStorageDisplay();
  renderActivityList();
  renderQuickAccess();
  renderPopularTags();
  renderTeamDocs();
  renderMyWorkflows();

  console.log('✅ Tableau de bord mis à jour');
}

function renderActivityList() {
  const list = document.getElementById('activityList');
  if (!list) { console.warn('activityList non trouvé'); return; }

  let activities = [];

  if (G.auditLogs && G.auditLogs.length > 0) {
    activities = G.auditLogs.slice(0, 10);
  } else {
    // Construire des activités synthétiques depuis les vraies données
    const recentDocs = G.documents.filter(d => !d.is_deleted).slice(0, 5);
    recentDocs.forEach(doc => activities.push({
      action: 'upload', target_type: 'document', target_id: doc.id,
      details: doc.name, created_at: doc.created_at
    }));
    const recentShares = G.shares.filter(s => s.sender_id === G.currentUser?.id).slice(0, 3);
    recentShares.forEach(share => activities.push({
      action: 'share', target_type: 'document', target_id: share.document_id,
      details: `Partagé avec ${share.recipient_email}`, created_at: share.created_at
    }));
    activities.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    activities = activities.slice(0, 10);
  }

  if (activities.length === 0) {
    list.innerHTML = `
      <div class="text-center py-8 text-blue-300/50">
        <i class="fas fa-folder-open text-2xl mb-2 block"></i>
        <p>Aucune activité récente</p>
        <p class="text-xs mt-2">Importez des documents pour voir l'activité</p>
      </div>`;
    return;
  }

  list.innerHTML = activities.map(act => `
    <div class="flex items-center gap-3 p-3 rounded-xl bg-blue-900/20 border border-blue-500/10 hover:bg-blue-900/30 transition-all group">
      <div class="w-8 h-8 rounded-lg ${getActionBgColor(act.action)} flex items-center justify-center flex-shrink-0">
        <i class="fas ${getActionIcon(act.action)} text-sm"></i>
      </div>
      <div class="flex-1 min-w-0">
        <p class="text-sm text-white">${getActionLabel(act.action)}${act.target_type ? ' · ' + act.target_type : ''}</p>
        <p class="text-xs text-blue-300/60 truncate">${act.details ? act.details.substring(0, 50) + (act.details.length > 50 ? '…' : '') : ''}</p>
        <p class="text-xs text-blue-400/50 mt-0.5">${formatDate(act.created_at)}</p>
      </div>
      ${act.target_id ? `<button onclick="openPreviewModal('${act.target_id}')" class="text-blue-400 hover:text-blue-300 text-xs opacity-0 group-hover:opacity-100 transition-opacity"><i class="fas fa-eye"></i></button>` : ''}
    </div>
  `).join('');
}

function getActionBgColor(action) {
  const colors = {
    login: 'bg-green-500/20',
    logout: 'bg-gray-500/20',
    upload: 'bg-blue-500/20',
    download: 'bg-purple-500/20',
    share: 'bg-cyan-500/20',
    delete: 'bg-red-500/20',
    restore: 'bg-green-500/20',
    view: 'bg-yellow-500/20',
    workflow: 'bg-orange-500/20',
    signature: 'bg-pink-500/20'
  };
  return colors[action] || 'bg-blue-500/20';
}

function getActionLabel(action) {
  const labels = {
    login: 'Connexion',
    logout: 'Déconnexion',
    upload: 'Import de document',
    download: 'Téléchargement',
    share: 'Partage de document',
    delete: 'Suppression',
    restore: 'Restauration',
    view: 'Consultation',
    workflow: 'Workflow',
    signature: 'Signature'
  };
  return labels[action] || action;
}

function getActionIcon(action) {
  const icons = { 
    login: 'fa-sign-in-alt', 
    logout: 'fa-sign-out-alt', 
    upload: 'fa-upload', 
    download: 'fa-download', 
    share: 'fa-share', 
    delete: 'fa-trash', 
    restore: 'fa-undo', 
    view_change: 'fa-eye', 
    validate: 'fa-check', 
    reject: 'fa-times' 
  };
  return icons[action] || 'fa-circle';
}

function renderQuickAccess() {
  const pdfCount = G.documents.filter(d => !d.is_deleted && d.type === 'pdf').length;
  const docCount = G.documents.filter(d => !d.is_deleted && d.type === 'doc').length;
  
  const quickPdfCount = document.getElementById('quickPdfCount');
  const quickDocCount = document.getElementById('quickDocCount');
  
  if (quickPdfCount) quickPdfCount.textContent = `${pdfCount} fichier(s)`;
  if (quickDocCount) quickDocCount.textContent = `${docCount} fichier(s)`;
}

function renderPopularTags() {
  const container = document.getElementById('popularTags');
  if (!container) return;
  
  const sorted = [...G.tags].sort((a, b) => (b.count || 0) - (a.count || 0)).slice(0, 8);
  if (sorted.length === 0) {
    container.innerHTML = '<span class="text-blue-300/50 text-sm">Aucun tag</span>';
    return;
  }
  
  container.innerHTML = sorted.map(t => `
    <span class="tag" style="background:${t.color}20;border-color:${t.color}40;color:${t.color}" onclick="filterByTag('${t.name}')">
      ${t.name}
    </span>
  `).join('');
}

function renderTeamDocs() {
  const list = document.getElementById('teamDocsList');
  if (!list) {
    console.warn('teamDocsList non trouvé');
    return;
  }
  
  // Afficher les documents de l'entreprise ou les documents récents
  let docs = G.documents.filter(d => !d.is_deleted);
  
  // Priorité aux documents d'entreprise
  const companyDocs = docs.filter(d => d.scope === 'company');
  if (companyDocs.length > 0) {
    docs = companyDocs;
  }
  
  docs = docs.slice(0, 5);
  
  if (docs.length === 0) {
    list.innerHTML = `
      <div class="text-center py-6">
        <i class="fas fa-folder-open text-blue-400/40 text-3xl mb-2 block"></i>
        <p class="text-blue-300/50 text-sm">Aucun document d'équipe</p>
        <button onclick="openUploadModal()" class="mt-2 text-xs text-blue-400 hover:text-blue-300">Importer un document →</button>
      </div>
    `;
    return;
  }
  
  list.innerHTML = docs.map(doc => `
    <div class="flex items-center gap-3 p-2 rounded-lg hover:bg-blue-500/10 cursor-pointer transition-all group" onclick="openPreviewModal('${doc.id}')">
      <div class="w-10 h-10 rounded-lg bg-blue-500/10 flex items-center justify-center flex-shrink-0">
        <i class="fas ${getFileIcon(doc.type).split(' ')[0]} text-lg"></i>
      </div>
      <div class="flex-1 min-w-0">
        <p class="text-sm text-white font-medium truncate">${escapeHtml(doc.name)}</p>
        <div class="flex items-center gap-2 mt-0.5">
          <span class="text-xs text-blue-300/60">${formatBytes(doc.size)}</span>
          <span class="text-xs text-blue-400/50">•</span>
          <span class="text-xs text-blue-300/60">${formatDate(doc.created_at)}</span>
          ${doc.scope === 'company' ? `<span class="collab-badge text-[10px]"><i class="fas fa-building"></i>Équipe</span>` : ''}
        </div>
      </div>
      <div class="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
        <button onclick="event.stopPropagation(); downloadDocument('${doc.id}')" class="p-1.5 rounded-lg hover:bg-blue-500/20 text-blue-400" title="Télécharger">
          <i class="fas fa-download text-xs"></i>
        </button>
        <button onclick="event.stopPropagation(); openMoveModal('${doc.id}')" class="p-1.5 rounded-lg hover:bg-yellow-500/20 text-yellow-400" title="Déplacer">
          <i class="fas fa-folder-open text-xs"></i>
        </button>
      </div>
    </div>
  `).join('');
}

function renderMyWorkflows() {
  const list = document.getElementById('myWorkflowsList');
  const badge = document.getElementById('myWorkflowsBadge');
  if (!list) return;
  
  const myWfs = G.workflows.filter(w => 
    (w.assignee_id === G.currentUser.id || w.created_by === G.currentUser.id) && 
    ['pending', 'in_review'].includes(w.status)
  ).slice(0, 5);
  
  if (badge) {
    if (myWfs.length > 0) {
      badge.textContent = myWfs.length;
      badge.classList.remove('hidden');
    } else {
      badge.classList.add('hidden');
    }
  }
  
  if (myWfs.length === 0) {
    list.innerHTML = `
      <div class="text-center py-6">
        <i class="fas fa-project-diagram text-orange-400/40 text-3xl mb-2 block"></i>
        <p class="text-blue-300/50 text-sm">Aucun workflow assigné</p>
        <button onclick="openCreateWorkflowModal()" class="mt-2 text-xs text-orange-400 hover:text-orange-300">Créer un workflow →</button>
      </div>
    `;
    return;
  }
  
  list.innerHTML = myWfs.map(wf => `
    <div class="flex items-center gap-3 p-2 rounded-lg hover:bg-orange-500/10 cursor-pointer transition-all group" onclick="openWfDetail('${wf.id}')">
      <div class="w-10 h-10 rounded-lg bg-orange-500/20 flex items-center justify-center text-orange-400 flex-shrink-0">
        <i class="fas fa-project-diagram text-lg"></i>
      </div>
      <div class="flex-1 min-w-0">
        <p class="text-sm text-white font-medium truncate">${escapeHtml(wf.title)}</p>
        <div class="flex items-center gap-2 mt-1">
          <span class="text-xs px-2 py-0.5 rounded-full ${getWfStatusClass(wf.status)}">${getWfStatusLabel(wf.status)}</span>
          <span class="text-xs text-blue-300/50">${formatDate(wf.created_at)}</span>
        </div>
      </div>
      <div class="opacity-0 group-hover:opacity-100 transition-opacity">
        <i class="fas fa-chevron-right text-blue-400/50"></i>
      </div>
    </div>
  `).join('');
}

// ─── Utilitaires ───
async function addAuditLog(action, targetType, targetId, details = '') {
  if (G._isDemo) return; // Mode démo : pas d'écriture Supabase
  try {
    const log = {
      id: generateId(),
      user_id: G.currentUser.id,
      user_email: G.currentUser.email,
      action: action,
      target_type: targetType,
      target_id: targetId,
      details: details,
      severity: ['delete', 'validate_user', 'account_deletion_request', 'role_change'].includes(action) ? 'warning' : 'info',
      created_at: new Date().toISOString()
    };

    const { error } = await G.supabase.from('audit_logs').insert(log);
    if (!error) {
      if (!G.auditLogs) G.auditLogs = [];
      G.auditLogs.unshift(log);
      if (G.auditLogs.length > 500) G.auditLogs.pop();
    }
  } catch (err) {
    console.warn('addAuditLog error (non-blocking):', err);
  }
}

// ─── Rich Editor — défini dans documents.js (stubs ui.js) ───
function openRichEditor(docId) {
  // Préférer openDocumentEditor si dispo (editor.js), sinon fallback modal
  if (typeof openDocumentEditor === 'function') { openDocumentEditor(docId); return; }
  const doc = G.documents.find(d => d.id === docId);
  if (!doc) return;
  const modal = document.getElementById('richEditorModal');
  if (modal) modal.classList.remove('hidden');
  const textarea = document.getElementById('richEditorTextarea');
  if (textarea) textarea.value = doc.content || '';
  showToast('Éditeur sécurisé (mode texte)', 'info');
}

function closeRichEditor() {
  const modal = document.getElementById('richEditorModal');
  if (modal) modal.classList.add('hidden');
}

function _onRichEditorInput() {}
function _saveRichContent() {
  const editorDiv = document.getElementById('richEditorContent');
  if (!editorDiv) return;
  const raw = editorDiv.innerHTML;
  const docId = G.currentDocId;
  if (docId && G.supabase) {
    G.supabase.from('documents').update({ content: raw, updated_at: new Date().toISOString() }).eq('id', docId)
      .then(() => showToast('Document enregistré', 'success'))
      .catch(() => showToast('Erreur sauvegarde', 'error'));
  }
}

// ─── Utilitaires ───
function generateId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID().replace(/-/g, '');
  }
  return Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15) + Date.now().toString(36);
}

function formatBytes(bytes, decimals = 2) {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
}

function formatDate(dateString) {
  if (!dateString) return '';
  const date = new Date(dateString);
  return date.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function getFileIcon(type) {
  const map = {
    img:    { icon: 'fa-file-image',       color: 'text-purple-400' },
    image:  { icon: 'fa-file-image',       color: 'text-purple-400' },
    video:  { icon: 'fa-file-video',       color: 'text-pink-400' },
    audio:  { icon: 'fa-file-audio',       color: 'text-green-400' },
    code:   { icon: 'fa-file-code',        color: 'text-cyan-400' },
    zip:    { icon: 'fa-file-archive',     color: 'text-yellow-400' },
    txt:    { icon: 'fa-file-alt',         color: 'text-gray-400' },
    unknown:{ icon: 'fa-file',             color: 'text-blue-400/70' },
    pdf: { icon: 'fa-file-pdf', color: 'text-red-400' },
    doc: { icon: 'fa-file-word', color: 'text-blue-400' },
    docx: { icon: 'fa-file-word', color: 'text-blue-400' },
    xls: { icon: 'fa-file-excel', color: 'text-green-400' },
    xlsx: { icon: 'fa-file-excel', color: 'text-green-400' },
    ppt: { icon: 'fa-file-powerpoint', color: 'text-orange-400' },
    pptx: { icon: 'fa-file-powerpoint', color: 'text-orange-400' },
    png: { icon: 'fa-file-image', color: 'text-purple-400' },
    jpg: { icon: 'fa-file-image', color: 'text-purple-400' },
    jpeg: { icon: 'fa-file-image', color: 'text-purple-400' },
    gif: { icon: 'fa-file-image', color: 'text-purple-400' },
    txt: { icon: 'fa-file-alt', color: 'text-gray-400' },
    zip: { icon: 'fa-file-archive', color: 'text-yellow-400' },
    mp4: { icon: 'fa-file-video', color: 'text-pink-400' },
    mp3: { icon: 'fa-file-audio', color: 'text-green-400' },
    json: { icon: 'fa-file-code', color: 'text-cyan-400' },
    html: { icon: 'fa-file-code', color: 'text-cyan-400' },
    css: { icon: 'fa-file-code', color: 'text-cyan-400' },
    js: { icon: 'fa-file-code', color: 'text-cyan-400' }
  };
  const m = map[type] || { icon: 'fa-file', color: 'text-blue-400' };
  return `${m.icon} ${m.color}`;
}

function getFileType(filename) {
  const ext = filename.split('.').pop().toLowerCase();
  const types = { 
    pdf: 'pdf',
    doc: 'doc',
    docx: 'doc',
    xls: 'xls',
    xlsx: 'xls',
    ppt: 'ppt',
    pptx: 'ppt',
    png: 'img',
    jpg: 'img',
    jpeg: 'img',
    gif: 'img',
    webp: 'img',
    svg: 'img',
    txt: 'txt',
    zip: 'zip',
    rar: 'zip',
    mp4: 'video',
    mp3: 'audio',
    json: 'code',
    xml: 'code',
    html: 'code',
    css: 'code',
    js: 'code'
  };
  return types[ext] || 'unknown';
}

// Correction : durée plus longue pour les erreurs
function showToast(message, type = 'info', duration = 4000) {
  const container = document.getElementById('toastContainer');
  if (!container) return;

  if (type === 'error') duration = 8000;

  const styles = {
    success: { bg: 'rgba(16,185,129,0.95)', icon: 'fa-check-circle',       border: 'rgba(16,185,129,0.4)' },
    error:   { bg: 'rgba(239,68,68,0.95)',  icon: 'fa-exclamation-circle',  border: 'rgba(239,68,68,0.4)'  },
    warning: { bg: 'rgba(245,158,11,0.95)', icon: 'fa-exclamation-triangle', border: 'rgba(245,158,11,0.4)' },
    info:    { bg: 'rgba(37,99,235,0.95)',  icon: 'fa-info-circle',          border: 'rgba(96,165,250,0.4)' }
  };
  const s = styles[type] || styles.info;

  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.style.cssText = `background:${s.bg};border-color:${s.border};`;
  // Certains appels passent une icône <i class="fas ..."> dans le message : on la retire (le toast a déjà la sienne),
  // le reste du texte reste échappé (anti-XSS : noms de fichiers, emails...).
  const cleanMsg = String(message).replace(/<i\s+class="fas[^"]*"[^>]*>\s*<\/i>/g, '').trim();
  toast.innerHTML = `<i class="fas ${s.icon}"></i><span>${escapeHtml(cleanMsg)}</span>`;
  container.appendChild(toast);

  setTimeout(() => {
    toast.classList.add('hiding');
    setTimeout(() => { if (toast.parentNode) toast.parentNode.removeChild(toast); }, 320);
  }, duration);
}

function handleDocDragStart(e, docId) {
  e.dataTransfer.setData('text/plain', docId);
}

function showDocContextMenu(e, docId) {
  e.preventDefault();
  e.stopPropagation();
  deleteDocument(docId);
}

// ─── Sécurité : Échappement HTML ───
function canValidateUsers() {
  if (!G.currentUser) return false;
  return G.currentUser.isSystemAdmin ||
    G.roles[G.currentUser.role]?.perms?.includes('validate_users') ||
    G.currentUser.role === 'admin';
}

function escapeHtml(str) {
  if (!str) return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ─── Helpers manquants ───

function getRoleBadgeClass(role) {
  const classes = { 
    admin: 'bg-red-500/20 text-red-400', 
    manager: 'bg-orange-500/20 text-orange-400', 
    editor: 'bg-blue-500/20 text-blue-400', 
    viewer: 'bg-gray-500/20 text-gray-400' 
  };
  return classes[role] || 'bg-gray-500/20 text-gray-400';
}

function renderFolderTreeRecursive(folderId, level = 0) {
  const folder = G.folders.find(f => f.id === folderId);
  if (!folder) return '';
  const children = G.folders.filter(f => f.parent_id === folderId);
  const indent = level * 12;
  return `
    <div style="margin-left: ${indent}px" class="cursor-pointer hover:bg-blue-500/10 rounded-lg">
      <div class="flex items-center gap-2 px-2 py-1 text-blue-300/70 text-xs" onclick="openFolder('${folder.id}', '${folder.name}')">
        <i class="fas fa-folder text-yellow-400 text-xs"></i>
        <span>${folder.name}</span>
      </div>
      ${children.map(c => renderFolderTreeRecursive(c.id, level + 1)).join('')}
    </div>
  `;
}

function updateFolderBreadcrumb() {
  const breadcrumb = document.getElementById('folderBreadcrumb');
  if (!breadcrumb) return;
  
  breadcrumb.innerHTML = G.folderPath.map((f, idx) => `
    <span class="flex items-center">
      ${idx > 0 ? '<i class="fas fa-chevron-right text-blue-400/40 text-xs mx-1"></i>' : ''}
      <button onclick="openFolder('${f.id}', '${f.name}')" class="text-sm ${idx === G.folderPath.length - 1 ? 'text-white font-semibold' : 'text-blue-400 hover:text-blue-300'}">${f.name}</button>
    </span>
  `).join('');
}

function getCoordinates(e) {
  const canvas = document.getElementById('signatureCanvas');
  if (!canvas) return { x: 0, y: 0 };
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;
  
  let clientX, clientY;
  if (e.touches) {
    clientX = e.touches[0].clientX;
    clientY = e.touches[0].clientY;
  } else {
    clientX = e.clientX;
    clientY = e.clientY;
  }
  
  const x = (clientX - rect.left) * scaleX;
  const y = (clientY - rect.top) * scaleY;
  return { x: Math.max(0, Math.min(canvas.width, x)), y: Math.max(0, Math.min(canvas.height, y)) };
}

function startDrawing(e) {
  e.preventDefault();
  const canvas = document.getElementById('signatureCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  isDrawing = true;
  const { x, y } = getCoordinates(e);
  lastX = x;
  lastY = y;
  ctx.beginPath();
  ctx.moveTo(x, y);
}

function draw(e) {
  e.preventDefault();
  if (!isDrawing) return;
  const canvas = document.getElementById('signatureCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const { x, y } = getCoordinates(e);
  ctx.lineTo(x, y);
  ctx.stroke();
  lastX = x;
  lastY = y;
}

function stopDrawing() {
  isDrawing = false;
  const canvas = document.getElementById('signatureCanvas');
  if (canvas) canvas.getContext('2d').beginPath();
}

function handleGlobalSearch(query) {
  const dropdown = document.getElementById('searchDropdown');
  if (!dropdown) return;
  
  if (!query || query.length < 2) {
    dropdown.classList.add('hidden');
    return;
  }
  
  const results = G.documents.filter(d => !d.is_deleted && d.name.toLowerCase().includes(query.toLowerCase())).slice(0, 5);
  if (results.length === 0) {
    dropdown.classList.add('hidden');
    return;
  }
  
  dropdown.classList.remove('hidden');
  dropdown.innerHTML = results.map(doc => `
    <div class="p-2 hover:bg-blue-500/10 cursor-pointer" onclick="openPreviewModal('${doc.id}'); document.getElementById('searchDropdown').classList.add('hidden');">
      <p class="text-white text-sm">${escapeHtml(doc.name)}</p>
      <p class="text-xs text-blue-300/60">${formatBytes(doc.size)}</p>
    </div>
  `).join('');
}

// ─── Initialisation ───
document.addEventListener('DOMContentLoaded', async () => {
  window.addEventListener('error', (e) => {
    console.error('❌ Erreur globale:', {
      message: e.message,
      filename: e.filename,
      lineno: e.lineno,
      colno: e.colno,
      error: e.error
    });
  });

  window.addEventListener('unhandledrejection', (e) => {
    console.error('❌ Promesse rejetée non gérée:', {
      reason: e.reason,
      promise: e.promise
    });
  });

  console.log('🚀 Démarrage de l\'application SystemesGED v7.0');

  const hasSession = await initSupabase();

  if (hasSession) {
    switchToMainApp();
  } else {
    const loginScreen = document.getElementById('loginScreen');
    const mainApp     = document.getElementById('mainApp');
    if (loginScreen) loginScreen.style.display = 'block';
    if (mainApp)     mainApp.style.display      = 'none';
  }

  // ══════════════════════════════════════════════
  // COLLABORATION TEMPS RÉEL + COMMENTAIRES + EDIT
  // (dispo qu'il y ait session ou non)
  // ══════════════════════════════════════════════
  {

  let _realtimeChannel = null;
  let _presenceUsers   = {};
  let _commentsCache   = {};

  // ── Présence temps réel ──
  function subscribePresence(docId) {
    if (_realtimeChannel) {
      G.supabase.removeChannel(_realtimeChannel);
      _realtimeChannel = null;
    }
    if (!docId || !G.supabase) return;

    _realtimeChannel = G.supabase.channel(`doc-presence:${docId}`, {
      config: { presence: { key: G.currentUser.id } }
    });

    _realtimeChannel
      .on('presence', { event: 'sync' }, () => {
        const state = _realtimeChannel.presenceState();
        _presenceUsers = {};
        Object.values(state).flat().forEach(u => { _presenceUsers[u.userId] = u; });
        renderPresenceBadges();
      })
      .on('broadcast', { event: 'comment' }, ({ payload }) => {
        if (payload.docId === docId) appendComment(payload);
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await _realtimeChannel.track({
            userId:    G.currentUser.id,
            userName:  G.currentUser.name || G.currentUser.email,
            userEmail: G.currentUser.email,
            joinedAt:  new Date().toISOString()
          });
        }
      });
  }

  function unsubscribePresence() {
    if (_realtimeChannel) {
      G.supabase.removeChannel(_realtimeChannel);
      _realtimeChannel = null;
    }
    _presenceUsers = {};
    renderPresenceBadges();
  }

  function renderPresenceBadges() {
    const container = document.getElementById('previewPresence');
    if (!container) return;
    const users = Object.values(_presenceUsers).filter(u => u.userId !== G.currentUser.id);
    if (!users.length) { container.innerHTML = ''; return; }
    container.innerHTML = users.slice(0, 5).map(u => {
      const initials = (u.userName || u.userEmail || '?').slice(0, 2).toUpperCase();
      const colors   = ['bg-green-500','bg-blue-500','bg-purple-500','bg-yellow-500','bg-red-500'];
      const color    = colors[u.userId?.charCodeAt(0) % colors.length] || 'bg-blue-500';
      return `<div class="w-7 h-7 rounded-full ${color} flex items-center justify-center text-white text-xs font-bold cursor-default" title="${escapeHtml(u.userName || u.userEmail)}">${initials}</div>`;
    }).join('') + (users.length > 5 ? `<span class="text-xs text-blue-400/60">+${users.length - 5}</span>` : '');
  }

  // Hooker closePreviewModal pour unsubscribe
  const _origClosePreview = closePreviewModal;
  window.closePreviewModal = function() {
    unsubscribePresence();
    const panel = document.getElementById('commentsPanel');
    if (panel) panel.classList.add('hidden');
    _origClosePreview();
  };

  // Hook openPreviewModal pour présence temps réel + commentaires
  const _origOpenPreview = openPreviewModal;
  window.openPreviewModal = async function(docId) {
    await _origOpenPreview(docId);
    subscribePresence(docId);
    loadComments(docId);
  };

  // ── Modifier un document Office avec sync automatique ──
  let _watchInterval  = null;
  let _watchFileHandle = null;
  let _watchLastModified = 0;
  let _watchDocId = null;

  async function editCurrentDocument() {
    const docId = G.currentDocId;
    const doc   = G.documents.find(d => d.id === docId);
    if (!doc) return;

    if (!window.showOpenFilePicker) {
      let fileUrl = doc.file_url;
      if (G.supabase && doc.storage_path) {
        const { data } = await G.supabase.storage.from(CONFIG.storageBucket).createSignedUrl(doc.storage_path, 3600);
        if (data?.signedUrl) fileUrl = data.signedUrl;
      }
      const a = document.createElement('a');
      a.href = fileUrl; a.download = doc.name; a.click();
      showToast(`📥 Téléchargé. Modifiez puis ré-importez manuellement via "Importer".`, 'warning', 6000);
      return;
    }

    showToast('⬇️ Téléchargement du fichier...', 'info', 3000);
    let fileUrl = doc.file_url;
    if (G.supabase && doc.storage_path) {
      const { data } = await G.supabase.storage.from(CONFIG.storageBucket).createSignedUrl(doc.storage_path, 3600);
      if (data?.signedUrl) fileUrl = data.signedUrl;
    }
    const a = document.createElement('a');
    a.href = fileUrl; a.download = doc.name; a.click();

    await new Promise(r => setTimeout(r, 1500));
    showToast('📂 Sélectionnez le fichier téléchargé pour activer la sync automatique', 'info', 6000);

    try {
      const ext = doc.name.split('.').pop().toLowerCase();
      const mimeMap = {
        docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        doc:  'application/msword',
        xls:  'application/vnd.ms-excel',
      };

      const [fileHandle] = await window.showOpenFilePicker({
        types: [{ description: 'Document Office', accept: { [mimeMap[ext] || '*/*']: [`.${ext}`] } }],
        multiple: false
      });

      stopFileWatch();

      _watchFileHandle  = fileHandle;
      _watchDocId       = docId;
      const initialFile = await fileHandle.getFile();
      _watchLastModified = initialFile.lastModified;

      showSyncBadge(doc.name, 'watching');

      _watchInterval = setInterval(async () => {
        try {
          const file = await _watchFileHandle.getFile();
          if (file.lastModified !== _watchLastModified) {
            _watchLastModified = file.lastModified;
            showSyncBadge(doc.name, 'uploading');
            await autoUploadNewVersion(docId, file);
            showSyncBadge(doc.name, 'synced');
            setTimeout(() => showSyncBadge(doc.name, 'watching'), 3000);
          }
        } catch(e) {
          stopFileWatch();
        }
      }, 3000);

      showToast(`✅ Sync activée pour "${doc.name}". Sauvegardez dans Office → mis à jour automatiquement !`, 'success', 8000);
      await addAuditLog('edit_sync_start', 'document', docId, `Sync automatique démarrée: ${doc.name}`);

    } catch(e) {
      if (e.name !== 'AbortError') showToast('Sync annulée', 'warning');
    }
  }

  function stopFileWatch() {
    if (_watchInterval) { clearInterval(_watchInterval); _watchInterval = null; }
    _watchFileHandle  = null;
    _watchDocId       = null;
    _watchLastModified = 0;
    hideSyncBadge();
  }

  function showSyncBadge(fileName, state) {
    let badge = document.getElementById('syncStatusBadge');
    if (!badge) {
      badge = document.createElement('div');
      badge.id = 'syncStatusBadge';
      badge.style.cssText = 'position:fixed;bottom:24px;right:24px;z-index:9999;padding:10px 16px;border-radius:12px;font-size:13px;font-weight:600;display:flex;align-items:center;gap:8px;box-shadow:0 4px 20px rgba(0,0,0,0.4);transition:all 0.3s ease;backdrop-filter:blur(12px);';
      document.body.appendChild(badge);
    }
    const configs = {
      watching:  { bg: 'rgba(30,58,138,0.95)', border: '1px solid rgba(96,165,250,0.4)', icon: '🔵', text: 'Sync active — en attente de modifications', pulse: true  },
      uploading: { bg: 'rgba(120,53,15,0.95)',  border: '1px solid rgba(251,191,36,0.4)',  icon: '⬆️', text: 'Mise à jour en cours...', pulse: false },
      synced:    { bg: 'rgba(6,78,59,0.95)',    border: '1px solid rgba(52,211,153,0.4)',  icon: '✅', text: 'Document synchronisé !', pulse: false },
      error:     { bg: 'rgba(127,29,29,0.95)',  border: '1px solid rgba(252,165,165,0.4)', icon: '❌', text: 'Erreur de sync', pulse: false },
    };
    const c = configs[state] || configs.watching;
    badge.style.background = c.bg;
    badge.style.border = c.border;
    badge.style.color = '#fff';
    badge.innerHTML = `
      <span>${c.icon}</span>
      <div>
        <div style="font-size:11px;opacity:0.7;margin-bottom:2px">${escapeHtml(fileName)}</div>
        <div>${c.text}</div>
      </div>
      <button onclick="stopFileWatch()" style="margin-left:8px;background:rgba(255,255,255,0.15);border:none;color:#fff;border-radius:6px;padding:2px 8px;cursor:pointer;font-size:11px">Arrêter</button>
    `;
  }

  function hideSyncBadge() {
    const badge = document.getElementById('syncStatusBadge');
    if (badge) badge.remove();
  }

  async function autoUploadNewVersion(docId, file) {
    const doc = G.documents.find(d => d.id === docId);
    if (!doc || !G.supabase) return;

    try {
      const { error: uploadError } = await G.supabase.storage
        .from(CONFIG.storageBucket)
        .upload(doc.storage_path, file, { upsert: true, contentType: file.type });

      if (uploadError) throw uploadError;

      const newVersion = (doc.version || 1) + 1;
      const { error: dbError } = await G.supabase.from('documents').update({
        version:    newVersion,
        size:       file.size,
        updated_at: new Date().toISOString()
      }).eq('id', docId);

      if (dbError) throw dbError;

      doc.version    = newVersion;
      doc.size       = file.size;
      doc.updated_at = new Date().toISOString();

      if (_realtimeChannel) {
        _realtimeChannel.send({
          type: 'broadcast',
          event: 'doc_updated',
          payload: { docId, version: newVersion, updatedBy: G.currentUser.name || G.currentUser.email }
        });
      }

      await addAuditLog('auto_version', 'document', docId, `Version ${newVersion} sauvegardée automatiquement (${formatBytes(file.size)})`);
      renderDocuments();
      updatePreviewMetadata(doc);
      console.log(`✅ Version ${newVersion} uploadée pour "${doc.name}"`);
    } catch(err) {
      console.error('autoUpload error:', err);
      showSyncBadge(doc.name, 'error');
      showToast('Erreur sync: ' + err.message, 'error');
    }
  }

  // Exposer stopFileWatch globalement
  if (typeof stopFileWatch !== 'undefined') window.stopFileWatch = stopFileWatch;

  // ── Commentaires ──
  function toggleCommentsPanel() {
    const panel = document.getElementById('commentsPanel');
    if (panel) panel.classList.toggle('hidden');
  }

  async function loadComments(docId) {
    if (!docId || !G.supabase) return;
    try {
      const { data } = await G.supabase.from('document_comments')
        .select('*').eq('document_id', docId).order('created_at', { ascending: true }).limit(100);
      _commentsCache[docId] = data || [];
      renderComments(docId);
    } catch(e) { /* table peut ne pas exister */ }
  }

  function renderComments(docId) {
    const list  = document.getElementById('commentsList');
    const count = document.getElementById('commentsCount');
    if (!list) return;
    const comments = _commentsCache[docId] || [];
    if (count) count.textContent = comments.length;
    if (!comments.length) {
      list.innerHTML = '<p class="text-blue-400/40 text-xs text-center py-4">Aucun commentaire. Soyez le premier !</p>';
      return;
    }
    list.innerHTML = comments.map(c => `
      <div class="flex gap-2">
        <div class="w-6 h-6 rounded-full bg-blue-500/30 flex items-center justify-center text-xs text-blue-300 flex-shrink-0">
          ${(c.user_name || c.user_email || '?').slice(0,1).toUpperCase()}
        </div>
        <div class="flex-1 bg-blue-900/30 rounded-lg px-3 py-2">
          <div class="flex items-center gap-2 mb-1">
            <span class="text-blue-300 text-xs font-medium">${escapeHtml(c.user_name || c.user_email || 'Anonyme')}</span>
            <span class="text-blue-400/40 text-xs">${formatDate(c.created_at)}</span>
          </div>
          <p class="text-white/80 text-xs">${escapeHtml(c.content)}</p>
        </div>
      </div>`).join('');
    list.scrollTop = list.scrollHeight;
  }

  function appendComment(payload) {
    const docId = G.currentDocId;
    if (!docId) return;
    if (!_commentsCache[docId]) _commentsCache[docId] = [];
    if (!_commentsCache[docId].find(c => c.id === payload.id)) {
      _commentsCache[docId].push(payload);
      renderComments(docId);
      const panel = document.getElementById('commentsPanel');
      if (panel?.classList.contains('hidden')) {
        showToast(`💬 Nouveau commentaire de ${payload.user_name || payload.user_email}`, 'info');
      }
    }
  }

  async function addComment() {
    const input = document.getElementById('newCommentInput');
    const text  = input?.value.trim();
    const docId = G.currentDocId;
    if (!text || !docId) return;

    const comment = {
      id:          generateId(),
      document_id: docId,
      user_id:     G.currentUser.id,
      user_name:   G.currentUser.name || G.currentUser.email,
      user_email:  G.currentUser.email,
      content:     text,
      created_at:  new Date().toISOString()
    };

    try {
      await G.supabase.from('document_comments').insert(comment);
    } catch(e) { /* table optionnelle */ }

    if (_realtimeChannel) {
      _realtimeChannel.send({ type: 'broadcast', event: 'comment', payload: { ...comment, docId } });
    }

    appendComment(comment);
    input.value = '';

    const panel = document.getElementById('commentsPanel');
    if (panel?.classList.contains('hidden')) panel.classList.remove('hidden');
  }

  // ── Onglets collaboration modal ──
  function switchCollabTab(tab) {
    ['invite','members','activity'].forEach(t => {
      document.getElementById(`collabTab${t.charAt(0).toUpperCase()+t.slice(1)}`)?.classList.add('hidden');
      const btn = document.getElementById(`tab${t.charAt(0).toUpperCase()+t.slice(1)}`);
      if (btn) { btn.classList.remove('bg-blue-500/30','text-white'); btn.classList.add('text-blue-300/70'); }
    });
    document.getElementById(`collabTab${tab.charAt(0).toUpperCase()+tab.slice(1)}`)?.classList.remove('hidden');
    const activeBtn = document.getElementById(`tab${tab.charAt(0).toUpperCase()+tab.slice(1)}`);
    if (activeBtn) { activeBtn.classList.add('bg-blue-500/30','text-white'); activeBtn.classList.remove('text-blue-300/70'); }

    if (tab === 'members') loadCollabMembers();
    if (tab === 'activity') loadCollabActivity();
    updateCollabPresence();
  }

  async function loadCollabMembers() {
    const docId = G.collabModalDocId;
    const list  = document.getElementById('collabMembersList');
    if (!list || !docId) return;
    const shares = G.shares.filter(s => s.document_id === docId);
    if (!shares.length) {
      list.innerHTML = '<p class="text-blue-400/40 text-xs text-center py-8">Aucun collaborateur invité.</p>';
      return;
    }
    list.innerHTML = shares.map(s => `
      <div class="flex items-center justify-between p-3 bg-blue-900/20 rounded-xl">
        <div class="flex items-center gap-3">
          <div class="w-8 h-8 rounded-full bg-blue-500/30 flex items-center justify-center text-blue-300 font-bold text-sm">
            ${(s.recipient_email || '?').slice(0,1).toUpperCase()}
          </div>
          <div>
            <p class="text-white text-sm">${escapeHtml(s.recipient_email || 'Inconnu')}</p>
            <p class="text-blue-400/50 text-xs">${s.permission === 'view' ? '👁 Lecture' : s.permission === 'download' ? '⬇ Téléchargement' : '✏ Modification'} • ${formatDate(s.created_at)}</p>
          </div>
        </div>
        <button onclick="revokeShare('${s.id}')" class="text-red-400/60 hover:text-red-400 text-xs p-1 rounded" title="Révoquer l'accès">
          <i class="fas fa-user-minus"></i>
        </button>
      </div>`).join('');
  }

  async function loadCollabActivity() {
    const docId = G.collabModalDocId;
    const list  = document.getElementById('collabActivityList');
    if (!list || !docId || !G.supabase) return;
    try {
      const { data } = await G.supabase.from('audit_logs')
        .select('*').eq('resource_id', docId).order('created_at', { ascending: false }).limit(20);
      if (!data?.length) {
        list.innerHTML = '<p class="text-blue-400/40 text-xs text-center py-8">Aucune activité enregistrée.</p>';
        return;
      }
      list.innerHTML = data.map(log => `
        <div class="flex items-start gap-2 p-2 rounded-lg hover:bg-blue-900/20">
          <i class="fas fa-circle text-blue-400/40 mt-1.5" style="font-size:6px"></i>
          <div>
            <p class="text-white/80 text-xs">${escapeHtml(log.details || log.action || '')}</p>
            <p class="text-blue-400/40 text-xs">${formatDate(log.created_at)}</p>
          </div>
        </div>`).join('');
    } catch(e) {
      list.innerHTML = '<p class="text-blue-400/40 text-xs text-center py-8">Activité non disponible.</p>';
    }
  }

  function updateCollabPresence() {
    const container = document.getElementById('collabPresenceList');
    if (!container) return;
    const users = Object.values(_presenceUsers);
    if (!users.length) {
      container.innerHTML = '<span class="text-blue-400/40 text-xs">Personne d\'autre en ligne</span>';
      return;
    }
    container.innerHTML = users.map(u => `
      <div class="flex items-center gap-2 px-3 py-1.5 bg-green-500/10 rounded-full">
        <div class="w-2 h-2 rounded-full bg-green-400 animate-pulse"></div>
        <span class="text-green-300 text-xs">${escapeHtml(u.userName || u.userEmail)}</span>
      </div>`).join('');
  }

  async function revokeShare(shareId) {
    if (!confirm('Révoquer cet accès ?')) return;
    const { error } = await G.supabase.from('shares').delete().eq('id', shareId);
    if (error) { showToast('Erreur: ' + error.message, 'error'); return; }
    G.shares = G.shares.filter(s => s.id !== shareId);
    showToast('Accès révoqué', 'success');
    loadCollabMembers();
  }

  // Exposer les nouvelles fonctions
  if (typeof editCurrentDocument !== 'undefined') window.editCurrentDocument = editCurrentDocument;
  if (typeof toggleCommentsPanel !== 'undefined') window.toggleCommentsPanel = toggleCommentsPanel;
  if (typeof addComment !== 'undefined') window.addComment = addComment;
  if (typeof switchCollabTab !== 'undefined') window.switchCollabTab = switchCollabTab;
  if (typeof revokeShare !== 'undefined') window.revokeShare = revokeShare;
  if (typeof loadCollabMembers !== 'undefined') window.loadCollabMembers = loadCollabMembers;
  if (typeof loadCollabActivity !== 'undefined') window.loadCollabActivity = loadCollabActivity;
  }
  
  // Exposer toutes les fonctions globalement
  if (typeof handleLogin !== 'undefined') window.handleLogin = handleLogin;
  if (typeof handleRegister !== 'undefined') window.handleRegister = handleRegister;
  if (typeof handleLogout !== 'undefined') window.handleLogout = handleLogout;
  if (typeof switchView !== 'undefined') window.switchView = switchView;
  if (typeof switchAuthTab !== 'undefined') window.switchAuthTab = switchAuthTab;
  if (typeof togglePwdInput !== 'undefined') window.togglePwdInput = togglePwdInput;
  if (typeof demoLogin !== 'undefined') window.demoLogin = demoLogin;
  if (typeof oauthLogin !== 'undefined') window.oauthLogin = oauthLogin;
  if (typeof openMobileSidebar !== 'undefined') window.openMobileSidebar = openMobileSidebar;
  if (typeof closeMobileSidebar !== 'undefined') window.closeMobileSidebar = closeMobileSidebar;
  if (typeof openUploadModal !== 'undefined') window.openUploadModal = openUploadModal;
  if (typeof closeUploadModal !== 'undefined') window.closeUploadModal = closeUploadModal;
  if (typeof handleDragOver !== 'undefined') window.handleDragOver = handleDragOver;
  if (typeof handleDragLeave !== 'undefined') window.handleDragLeave = handleDragLeave;
  if (typeof handleDrop !== 'undefined') window.handleDrop = handleDrop;
  if (typeof handleDocDrop !== 'undefined') window.handleDocDrop = handleDocDrop;
  if (typeof handleFileSelect !== 'undefined') window.handleFileSelect = handleFileSelect;
  if (typeof handleFilePickerSelect !== 'undefined') window.handleFilePickerSelect = handleFilePickerSelect;
  if (typeof addFilesToSelection !== 'undefined') window.addFilesToSelection = addFilesToSelection;
  if (typeof removeFileFromSelection !== 'undefined') window.removeFileFromSelection = removeFileFromSelection;
  if (typeof addUploadTag !== 'undefined') window.addUploadTag = addUploadTag;
  if (typeof removeUploadTag !== 'undefined') window.removeUploadTag = removeUploadTag;
  if (typeof uploadDocument !== 'undefined') window.uploadDocument = uploadDocument;
  if (typeof setDocScope !== 'undefined') window.setDocScope = setDocScope;
  if (typeof downloadDocument !== 'undefined') window.downloadDocument = downloadDocument;
  if (typeof downloadCurrentDocument !== 'undefined') window.downloadCurrentDocument = downloadCurrentDocument;
  if (typeof shareCurrentDocument !== 'undefined') window.shareCurrentDocument = shareCurrentDocument;
  if (typeof deleteDocument !== 'undefined') window.deleteDocument = deleteDocument;
  if (typeof openPreviewModal !== 'undefined') window.openPreviewModal = openPreviewModal;
  if (typeof closePreviewModal !== 'undefined') window.closePreviewModal = closePreviewModal;
  if (typeof openShareModal !== 'undefined') window.openShareModal = openShareModal;
  if (typeof closeShareModal !== 'undefined') window.closeShareModal = closeShareModal;
  if (typeof switchShareTab !== 'undefined') window.switchShareTab = switchShareTab;
  if (typeof shareDocument !== 'undefined') window.shareDocument = shareDocument;
  if (typeof revokeShare !== 'undefined') window.revokeShare = revokeShare;
  if (typeof loadShareHistory !== 'undefined') window.loadShareHistory = loadShareHistory;
  if (typeof switchSharedTab !== 'undefined') window.switchSharedTab = switchSharedTab;
  if (typeof renderDashboard !== 'undefined') window.renderDashboard = renderDashboard;
  if (typeof renderShared !== 'undefined') window.renderShared = renderShared;
  if (typeof renderDocuments !== 'undefined') window.renderDocuments = renderDocuments;
  if (typeof filterDocuments !== 'undefined') window.filterDocuments = filterDocuments;
  if (typeof closeWfDetailModal !== 'undefined') window.closeWfDetailModal = closeWfDetailModal;
  if (typeof switchWfView !== 'undefined') window.switchWfView = switchWfView;
  if (typeof switchDocsTab !== 'undefined') window.switchDocsTab = switchDocsTab;
  if (typeof toggleViewMode !== 'undefined') window.toggleViewMode = toggleViewMode;
  if (typeof applyFilters !== 'undefined') window.applyFilters = applyFilters;
  if (typeof clearFilters !== 'undefined') window.clearFilters = clearFilters;
  if (typeof filterByType !== 'undefined') window.filterByType = filterByType;
  if (typeof filterByTag !== 'undefined') window.filterByTag = filterByTag;
  if (typeof renderWorkflows !== 'undefined') window.renderWorkflows = renderWorkflows;
  if (typeof openCreateWorkflowModal !== 'undefined') window.openCreateWorkflowModal = openCreateWorkflowModal;
  if (typeof closeWorkflowModal !== 'undefined') window.closeWorkflowModal = closeWorkflowModal;
  if (typeof createWorkflow !== 'undefined') window.createWorkflow = createWorkflow;
  if (typeof actOnWorkflow !== 'undefined') window.actOnWorkflow = actOnWorkflow;
  if (typeof addWfComment !== 'undefined') window.addWfComment = addWfComment;
  if (typeof openWfDetail !== 'undefined') window.openWfDetail = openWfDetail;
  if (typeof closeWfDetail !== 'undefined') window.closeWfDetail = closeWfDetail;
  if (typeof filterWorkflows !== 'undefined') window.filterWorkflows = filterWorkflows;
  if (typeof searchWorkflows !== 'undefined') window.searchWorkflows = searchWorkflows;
  if (typeof setWfView !== 'undefined') window.setWfView = setWfView;
  if (typeof renderUsers !== 'undefined') window.renderUsers = renderUsers;
  if (typeof getRoleBadgeClass !== 'undefined') window.getRoleBadgeClass = getRoleBadgeClass;
  if (typeof addAuditLog !== 'undefined') window.addAuditLog = addAuditLog;
  if (typeof renderFolderContents !== 'undefined') window.renderFolderContents = renderFolderContents;
  if (typeof updatePendingUsersCount !== 'undefined') window.updatePendingUsersCount = updatePendingUsersCount;
  if (typeof clearTagFilter !== 'undefined') window.clearTagFilter = clearTagFilter;
  if (typeof loadDeletedDocs !== 'undefined') window.loadDeletedDocs = loadDeletedDocs;
  if (typeof validateUser !== 'undefined') window.validateUser = validateUser;
  if (typeof deleteUser !== 'undefined') window.deleteUser = deleteUser;
  if (typeof resetUserPassword !== 'undefined') window.resetUserPassword = resetUserPassword;
  if (typeof openCreateUserModal !== 'undefined') window.openCreateUserModal = openCreateUserModal;
  if (typeof closeAddUserModal !== 'undefined') window.closeAddUserModal = closeAddUserModal;
  if (typeof addUser !== 'undefined') window.addUser = addUser;
  if (typeof renderPendingUsers !== 'undefined') window.renderPendingUsers = renderPendingUsers;
  if (typeof refreshPendingUsers !== 'undefined') window.refreshPendingUsers = refreshPendingUsers;
  if (typeof approveAllPending !== 'undefined') window.approveAllPending = approveAllPending;
  if (typeof rejectAllPending !== 'undefined') window.rejectAllPending = rejectAllPending;
  if (typeof renderTags !== 'undefined') window.renderTags = renderTags;
  if (typeof createTag !== 'undefined') window.createTag = createTag;
  if (typeof deleteTag !== 'undefined') window.deleteTag = deleteTag;
  if (typeof renderSettings !== 'undefined') window.renderSettings = renderSettings;
  if (typeof saveProfile !== 'undefined') window.saveProfile = saveProfile;
  if (typeof toggleSetting !== 'undefined') window.toggleSetting = toggleSetting;
  if (typeof renderBilling !== 'undefined') window.renderBilling = renderBilling;
  if (typeof selectPlan !== 'undefined') window.selectPlan = selectPlan;
  if (typeof simulateUpgrade !== 'undefined') window.simulateUpgrade = simulateUpgrade;
  if (typeof renderSecurity !== 'undefined') window.renderSecurity = renderSecurity;
  if (typeof exportAuditLog !== 'undefined') window.exportAuditLog = exportAuditLog;
  if (typeof exportAllData !== 'undefined') window.exportAllData = exportAllData;
  if (typeof exportDocumentsCsv !== 'undefined') window.exportDocumentsCsv = exportDocumentsCsv;
  if (typeof switchSecurityTab !== 'undefined') window.switchSecurityTab = switchSecurityTab;
  if (typeof restoreDocument !== 'undefined') window.restoreDocument = restoreDocument;
  if (typeof generateApiKey !== 'undefined') window.generateApiKey = generateApiKey;
  if (typeof renderSysLogs !== 'undefined') window.renderSysLogs = renderSysLogs;
  if (typeof filterLogs !== 'undefined') window.filterLogs = filterLogs;
  if (typeof clearSysLogs !== 'undefined') window.clearSysLogs = clearSysLogs;
  if (typeof exportSysLogs !== 'undefined') window.exportSysLogs = exportSysLogs;
  if (typeof renderRBAC !== 'undefined') window.renderRBAC = renderRBAC;
  if (typeof openRoleModal !== 'undefined') window.openRoleModal = openRoleModal;
  if (typeof closeRoleModal !== 'undefined') window.closeRoleModal = closeRoleModal;
  if (typeof saveRole !== 'undefined') window.saveRole = saveRole;
  if (typeof renderAnalytics !== 'undefined') window.renderAnalytics = renderAnalytics;
  if (typeof exportAnalytics !== 'undefined') window.exportAnalytics = exportAnalytics;
  if (typeof renderFolderTree !== 'undefined') window.renderFolderTree = renderFolderTree;
  if (typeof deleteFolder !== 'undefined') window.deleteFolder = deleteFolder;
  if (typeof loadExistingSignatures !== 'undefined') window.loadExistingSignatures = loadExistingSignatures;
  if (typeof deleteRule !== 'undefined') window.deleteRule = deleteRule;
  if (typeof deleteBackup !== 'undefined') window.deleteBackup = deleteBackup;
  if (typeof refreshAnalytics !== 'undefined') window.refreshAnalytics = refreshAnalytics;
  if (typeof renderFolders !== 'undefined') window.renderFolders = renderFolders;
  if (typeof openFolder !== 'undefined') window.openFolder = openFolder;
  if (typeof openFolderModal !== 'undefined') window.openFolderModal = openFolderModal;
  if (typeof closeFolderModal !== 'undefined') window.closeFolderModal = closeFolderModal;
  if (typeof createFolder !== 'undefined') window.createFolder = createFolder;
  if (typeof moveDocument !== 'undefined') window.moveDocument = moveDocument;
  if (typeof renderSignatures !== 'undefined') window.renderSignatures = renderSignatures;
  if (typeof openSignModal !== 'undefined') window.openSignModal = openSignModal;
  if (typeof closeSignModal !== 'undefined') window.closeSignModal = closeSignModal;
  if (typeof clearSignature !== 'undefined') window.clearSignature = clearSignature;
  if (typeof submitSignature !== 'undefined') window.submitSignature = submitSignature;
  if (typeof openRequestSignatureModal !== 'undefined') window.openRequestSignatureModal = openRequestSignatureModal;
  if (typeof closeRequestSignatureModal !== 'undefined') window.closeRequestSignatureModal = closeRequestSignatureModal;
  if (typeof requestSignature !== 'undefined') window.requestSignature = requestSignature;
  if (typeof renderAI !== 'undefined') window.renderAI = renderAI;
  if (typeof analyzeDocument !== 'undefined') window.analyzeDocument = analyzeDocument;
  if (typeof analyzeAllDocuments !== 'undefined') window.analyzeAllDocuments = analyzeAllDocuments;
  if (typeof askAI !== 'undefined') window.askAI = askAI;
  if (typeof renderAutomation !== 'undefined') window.renderAutomation = renderAutomation;
  if (typeof openWfRuleModal !== 'undefined') window.openWfRuleModal = openWfRuleModal;
  if (typeof closeWfRuleModal !== 'undefined') window.closeWfRuleModal = closeWfRuleModal;
  if (typeof createWfRule !== 'undefined') window.createWfRule = createWfRule;
  if (typeof quickCreateRule !== 'undefined') window.quickCreateRule = quickCreateRule;
  if (typeof renderIntegrations !== 'undefined') window.renderIntegrations = renderIntegrations;
  if (typeof connectIntegration !== 'undefined') window.connectIntegration = connectIntegration;
  if (typeof addWebhook !== 'undefined') window.addWebhook = addWebhook;
  if (typeof renderBackups !== 'undefined') window.renderBackups = renderBackups;
  if (typeof createBackup !== 'undefined') window.createBackup = createBackup;
  if (typeof restoreBackup !== 'undefined') window.restoreBackup = restoreBackup;
  if (typeof toggleAutoBackup !== 'undefined') window.toggleAutoBackup = toggleAutoBackup;
  if (typeof saveBackupSettings !== 'undefined') window.saveBackupSettings = saveBackupSettings;
  if (typeof renderApiKeys !== 'undefined') window.renderApiKeys = renderApiKeys;
  if (typeof generateApiKeyV6 !== 'undefined') window.generateApiKeyV6 = generateApiKeyV6;
  if (typeof revokeApiKey !== 'undefined') window.revokeApiKey = revokeApiKey;
  if (typeof copyApiKey !== 'undefined') window.copyApiKey = copyApiKey;
  if (typeof renderBillingV6 !== 'undefined') window.renderBillingV6 = renderBillingV6;
  if (typeof renderAuditV6 !== 'undefined') window.renderAuditV6 = renderAuditV6;
  if (typeof setAuditFilter !== 'undefined') window.setAuditFilter = setAuditFilter;
  if (typeof filterAuditLogs !== 'undefined') window.filterAuditLogs = filterAuditLogs;
  if (typeof clearAuditFilters !== 'undefined') window.clearAuditFilters = clearAuditFilters;
  if (typeof prevAuditPage !== 'undefined') window.prevAuditPage = prevAuditPage;
  if (typeof nextAuditPage !== 'undefined') window.nextAuditPage = nextAuditPage;
  if (typeof handleGlobalSearch !== 'undefined') window.handleGlobalSearch = handleGlobalSearch;
  if (typeof runAdvSearch !== 'undefined') window.runAdvSearch = runAdvSearch;
  if (typeof clearAdvSearch !== 'undefined') window.clearAdvSearch = clearAdvSearch;
  if (typeof runFTSearch !== 'undefined') window.runFTSearch = runFTSearch;
  if (typeof renderAdvancedSearch !== 'undefined') window.renderAdvancedSearch = renderAdvancedSearch;
  if (typeof renderVersioning !== 'undefined') window.renderVersioning = renderVersioning;
  if (typeof filterVersionDocs !== 'undefined') window.filterVersionDocs = filterVersionDocs;
  if (typeof restoreVersion !== 'undefined') window.restoreVersion = restoreVersion;
  if (typeof renderSearchV7 !== 'undefined') window.renderSearchV7 = renderSearchV7;
  if (typeof renderRBACV7 !== 'undefined') window.renderRBACV7 = renderRBACV7;
  if (typeof updateUserRole !== 'undefined') window.updateUserRole = updateUserRole;
  if (typeof createRoleV7 !== 'undefined') window.createRoleV7 = createRoleV7;
  if (typeof openRichEditor !== 'undefined') window.openRichEditor = openRichEditor;
  if (typeof closeRichEditor !== 'undefined') window.closeRichEditor = closeRichEditor;
  if (typeof _onRichEditorInput !== 'undefined') window._onRichEditorInput = _onRichEditorInput;
  if (typeof _saveRichContent !== 'undefined') window._saveRichContent = _saveRichContent;
  if (typeof handleDocDragStart !== 'undefined') window.handleDocDragStart = handleDocDragStart;
  if (typeof showDocContextMenu !== 'undefined') window.showDocContextMenu = showDocContextMenu;
  if (typeof canValidateUsers !== 'undefined') window.canValidateUsers = canValidateUsers;
  if (typeof formatBytes !== 'undefined') window.formatBytes = formatBytes;
  if (typeof formatDate !== 'undefined') window.formatDate = formatDate;
  if (typeof getFileIcon !== 'undefined') window.getFileIcon = getFileIcon;
  if (typeof showToast !== 'undefined') window.showToast = showToast;
  if (typeof openResetModal !== 'undefined') window.openResetModal = openResetModal;
  if (typeof closeResetModal !== 'undefined') window.closeResetModal = closeResetModal;
  if (typeof sendResetEmail !== 'undefined') window.sendResetEmail = sendResetEmail;
  if (typeof generatePublicLink !== 'undefined') window.generatePublicLink = generatePublicLink;
  if (typeof copyShareLink !== 'undefined') window.copyShareLink = copyShareLink;
  if (typeof scanAllDocuments !== 'undefined') window.scanAllDocuments = scanAllDocuments;
  if (typeof renderAuditLog !== 'undefined') window.renderAuditLog = renderAuditLog;
  if (typeof exportUserData !== 'undefined') window.exportUserData = exportUserData;
  if (typeof requestAccountDeletion !== 'undefined') window.requestAccountDeletion = requestAccountDeletion;
  if (typeof copySqlSchema !== 'undefined') window.copySqlSchema = copySqlSchema;
  if (typeof openDangerModal !== 'undefined') window.openDangerModal = openDangerModal;
  if (typeof closeNotifPanel !== 'undefined') window.closeNotifPanel = closeNotifPanel;
  if (typeof toggleNotifications !== 'undefined') window.toggleNotifications = toggleNotifications;
  if (typeof markAllNotifRead !== 'undefined') window.markAllNotifRead = markAllNotifRead;
  if (typeof refreshShares !== 'undefined') window.refreshShares = refreshShares;
  if (typeof openMoveModal !== 'undefined') window.openMoveModal = openMoveModal;
  if (typeof closeMoveModal !== 'undefined') window.closeMoveModal = closeMoveModal;
  if (typeof confirmMoveDocument !== 'undefined') window.confirmMoveDocument = confirmMoveDocument;
  if (typeof openCollabModal !== 'undefined') window.openCollabModal = openCollabModal;
  if (typeof closeCollabModal !== 'undefined') window.closeCollabModal = closeCollabModal;
  if (typeof inviteCollaborator !== 'undefined') window.inviteCollaborator = inviteCollaborator;
  if (typeof openQuickShareModal !== 'undefined') window.openQuickShareModal = openQuickShareModal;
  if (typeof closeQuickShareModal !== 'undefined') window.closeQuickShareModal = closeQuickShareModal;
  if (typeof switchQuickShareTab !== 'undefined') window.switchQuickShareTab = switchQuickShareTab;
  if (typeof executeQuickShare !== 'undefined') window.executeQuickShare = executeQuickShare;
  if (typeof addShareRecipient !== 'undefined') window.addShareRecipient = addShareRecipient;
  if (typeof handleShareEmailKeydown !== 'undefined') window.handleShareEmailKeydown = handleShareEmailKeydown;
  if (typeof suggestShareRecipients !== 'undefined') window.suggestShareRecipients = suggestShareRecipients;
  if (typeof selectQsSuggestion !== 'undefined') window.selectQsSuggestion = selectQsSuggestion;
  if (typeof toggleQsLinkPwd !== 'undefined') window.toggleQsLinkPwd = toggleQsLinkPwd;
  if (typeof toggleQsLinkMaxViews !== 'undefined') window.toggleQsLinkMaxViews = toggleQsLinkMaxViews;
  if (typeof openShareDetailModal !== 'undefined') window.openShareDetailModal = openShareDetailModal;
  if (typeof closeShareDetailModal !== 'undefined') window.closeShareDetailModal = closeShareDetailModal;
  if (typeof filterSharedView !== 'undefined') window.filterSharedView = filterSharedView;
  if (typeof clearSharedFilters !== 'undefined') window.clearSharedFilters = clearSharedFilters;
  if (typeof createPublicLink !== 'undefined') window.createPublicLink = createPublicLink;
  if (typeof copyPublicLink !== 'undefined') window.copyPublicLink = copyPublicLink;
  if (typeof copyQsLink !== 'undefined') window.copyQsLink = copyQsLink;
  if (typeof shareViaEmail !== 'undefined') window.shareViaEmail = shareViaEmail;
  if (typeof revokePublicLink !== 'undefined') window.revokePublicLink = revokePublicLink;
  if (typeof deletePublicLink !== 'undefined') window.deletePublicLink = deletePublicLink;
  if (typeof extendPublicLink !== 'undefined') window.extendPublicLink = extendPublicLink;
  if (typeof loadShareActivity !== 'undefined') window.loadShareActivity = loadShareActivity;
  if (typeof extendShare !== 'undefined') window.extendShare = extendShare;
  if (typeof renewShare !== 'undefined') window.renewShare = renewShare;
  if (typeof deleteShareRecord !== 'undefined') window.deleteShareRecord = deleteShareRecord;
  if (typeof purgeExpiredShares !== 'undefined') window.purgeExpiredShares = purgeExpiredShares;
  if (typeof toggleBulkSelect !== 'undefined') window.toggleBulkSelect = toggleBulkSelect;
  if (typeof bulkRevokeSelected !== 'undefined') window.bulkRevokeSelected = bulkRevokeSelected;
  if (typeof bulkExtendSelected !== 'undefined') window.bulkExtendSelected = bulkExtendSelected;
  if (typeof clearBulkSelection !== 'undefined') window.clearBulkSelection = clearBulkSelection;
  if (typeof exportSearchResults !== 'undefined') window.exportSearchResults = exportSearchResults;
  if (typeof createNewVersion !== 'undefined') window.createNewVersion = createNewVersion;
  if (typeof confirmCreateNewVersion !== 'undefined') window.confirmCreateNewVersion = confirmCreateNewVersion;
  if (typeof handleNewVersionFile !== 'undefined') window.handleNewVersionFile = handleNewVersionFile;
  if (typeof showVersionHistory !== 'undefined') window.showVersionHistory = showVersionHistory;
  if (typeof downloadVersion !== 'undefined') window.downloadVersion = downloadVersion;
  if (typeof compareVersions !== 'undefined') window.compareVersions = compareVersions;
  if (typeof searchSysLogs !== 'undefined') window.searchSysLogs = searchSysLogs;
  if (typeof sysLogsPrevPage !== 'undefined') window.sysLogsPrevPage = sysLogsPrevPage;
  if (typeof sysLogsNextPage !== 'undefined') window.sysLogsNextPage = sysLogsNextPage;
  if (typeof toggleSysLogsAutoRefresh !== 'undefined') window.toggleSysLogsAutoRefresh = toggleSysLogsAutoRefresh;
// stopFileWatch is exposed inside DOMContentLoaded block above
});

// ─── Exposition globale — ui.js ───
if (typeof switchView !== 'undefined') window.switchView = switchView;
if (typeof openMobileSidebar !== 'undefined') window.openMobileSidebar = openMobileSidebar;
if (typeof closeMobileSidebar !== 'undefined') window.closeMobileSidebar = closeMobileSidebar;
if (typeof renderDashboard !== 'undefined') window.renderDashboard = renderDashboard;
if (typeof updateBadges !== 'undefined') window.updateBadges = updateBadges;
if (typeof updateUI !== 'undefined') window.updateUI = updateUI;
if (typeof updateUserDisplay !== 'undefined') window.updateUserDisplay = updateUserDisplay;
if (typeof updateMenuVisibility !== 'undefined') window.updateMenuVisibility = updateMenuVisibility;
if (typeof updateStorageDisplay !== 'undefined') window.updateStorageDisplay = updateStorageDisplay;
if (typeof formatBytes !== 'undefined') window.formatBytes = formatBytes;
if (typeof formatDate !== 'undefined') window.formatDate = formatDate;
if (typeof getFileIcon !== 'undefined') window.getFileIcon = getFileIcon;
if (typeof showToast !== 'undefined') window.showToast = showToast;
if (typeof escapeHtml !== 'undefined') window.escapeHtml = escapeHtml;
if (typeof getRoleBadgeClass !== 'undefined') window.getRoleBadgeClass = getRoleBadgeClass;
if (typeof generateId !== 'undefined') window.generateId = generateId;
if (typeof canValidateUsers !== 'undefined') window.canValidateUsers = canValidateUsers;
if (typeof addAuditLog !== 'undefined') window.addAuditLog = addAuditLog;
if (typeof handleGlobalSearch !== 'undefined') window.handleGlobalSearch = handleGlobalSearch;
if (typeof openResetModal !== 'undefined') window.openResetModal = openResetModal;
if (typeof closeResetModal !== 'undefined') window.closeResetModal = closeResetModal;
if (typeof sendResetEmail !== 'undefined') window.sendResetEmail = sendResetEmail;
if (typeof closeNotifPanel !== 'undefined') window.closeNotifPanel = closeNotifPanel;
if (typeof toggleNotifications !== 'undefined') window.toggleNotifications = toggleNotifications;
if (typeof markAllNotifRead !== 'undefined') window.markAllNotifRead = markAllNotifRead;
if (typeof openRichEditor !== 'undefined') window.openRichEditor = openRichEditor;
if (typeof closeRichEditor !== 'undefined') window.closeRichEditor = closeRichEditor;
if (typeof _onRichEditorInput !== 'undefined') window._onRichEditorInput = _onRichEditorInput;
if (typeof _saveRichContent !== 'undefined') window._saveRichContent = _saveRichContent;
if (typeof renderAdvancedSearch !== 'undefined') window.renderAdvancedSearch = renderAdvancedSearch;
if (typeof runAdvSearch !== 'undefined') window.runAdvSearch = runAdvSearch;
if (typeof clearAdvSearch !== 'undefined') window.clearAdvSearch = clearAdvSearch;
if (typeof runFTSearch !== 'undefined') window.runFTSearch = runFTSearch;
if (typeof renderSearchV7 !== 'undefined') window.renderSearchV7 = renderSearchV7;
if (typeof renderVersioning !== 'undefined') window.renderVersioning = renderVersioning;
if (typeof filterVersionDocs !== 'undefined') window.filterVersionDocs = filterVersionDocs;
if (typeof restoreVersion !== 'undefined') window.restoreVersion = restoreVersion;
if (typeof createNewVersion !== 'undefined') window.createNewVersion = createNewVersion;
if (typeof confirmCreateNewVersion !== 'undefined') window.confirmCreateNewVersion = confirmCreateNewVersion;
if (typeof handleNewVersionFile !== 'undefined') window.handleNewVersionFile = handleNewVersionFile;
if (typeof showVersionHistory !== 'undefined') window.showVersionHistory = showVersionHistory;
if (typeof downloadVersion !== 'undefined') window.downloadVersion = downloadVersion;
if (typeof compareVersions !== 'undefined') window.compareVersions = compareVersions;
if (typeof exportSearchResults !== 'undefined') window.exportSearchResults = exportSearchResults;
if (typeof searchSysLogs !== 'undefined') window.searchSysLogs = searchSysLogs;
if (typeof sysLogsPrevPage !== 'undefined') window.sysLogsPrevPage = sysLogsPrevPage;
if (typeof sysLogsNextPage !== 'undefined') window.sysLogsNextPage = sysLogsNextPage;
if (typeof toggleSysLogsAutoRefresh !== 'undefined') window.toggleSysLogsAutoRefresh = toggleSysLogsAutoRefresh;
