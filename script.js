/* ═══════════════════════════════════════════════════════════════
   🌿 Reto de Bienestar — JavaScript (Backend con Supabase)
   ═══════════════════════════════════════════════════════════════ */

// ─── Configuración de Supabase ───
const supabaseUrl = 'https://oqmomudrplcxgldbrwvl.supabase.co';
const supabaseKey = 'sb_publishable_oVFMjR0Upwl6IXV3yD9c7Q_DAFcaphz'; // Si esta key te da error, busca la 'anon public' (normalmente empieza con eyJ)
const supabaseClient = window.supabase.createClient(supabaseUrl, supabaseKey);

// ─── State ───
let currentDay = 1;
let breathingActive = false;
let breathingInterval = null;
let isLoading = false;
window.allEvidencias = [];

// ─── Init ───
document.addEventListener('DOMContentLoaded', async () => {
    createParticles();
    
    // Recordar el nombre de usuario localmente
    const savedName = localStorage.getItem('reto_user_name');
    if (savedName) {
        for (let d = 1; d <= 5; d++) {
            const nameInput = document.getElementById(`name-${d}`);
            if (nameInput) nameInput.value = savedName;
        }
    }

    // Cargar feed global desde Supabase
    await loadAllGalleries();
});

// ─── Particles ───
function createParticles() {
    const container = document.getElementById('particles');
    if (!container) return;
    for (let i = 0; i < 25; i++) {
        const p = document.createElement('div');
        p.className = 'particle';
        p.style.left = Math.random() * 100 + '%';
        p.style.top = Math.random() * 100 + '%';
        p.style.animationDelay = Math.random() * 15 + 's';
        p.style.animationDuration = 10 + Math.random() * 10 + 's';
        p.style.width = 3 + Math.random() * 5 + 'px';
        p.style.height = p.style.width;
        container.appendChild(p);
    }
}

// ─── Scroll to challenge ───
function scrollToChallenge() {
    const nav = document.getElementById('daysNav');
    if (nav) {
        nav.scrollIntoView({ behavior: 'smooth' });
    }
}

// ─── Day Navigation ───
function showDay(day) {
    currentDay = day;

    document.querySelectorAll('.day-tab').forEach(tab => {
        tab.classList.toggle('active', parseInt(tab.dataset.day) === day);
    });

    for (let d = 1; d <= 5; d++) {
        const card = document.getElementById(`day-${d}`);
        if (card) {
            if (d === day) {
                card.classList.add('visible');
                card.style.animation = 'none';
                card.offsetHeight; // trigger reflow
                card.style.animation = 'fadeInCard 0.4s ease';
            } else {
                card.classList.remove('visible');
            }
        }
    }
}

// ─── File Upload (Preview) ───
function handleUpload(day, input) {
    const file = input.files[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
        showToast('Por favor selecciona una imagen válida');
        return;
    }
    if (file.size > 10 * 1024 * 1024) {
        showToast('La imagen es muy grande (máx 10MB)');
        return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
        const preview = document.getElementById(`preview-${day}`);
        const placeholder = document.getElementById(`placeholder-${day}`);
        const uploadZone = document.getElementById(`upload-${day}`);
        if (preview && placeholder) {
            preview.src = e.target.result;
            preview.style.display = 'block';
            placeholder.style.display = 'none';
            uploadZone.classList.add('has-image');
        }
    };
    reader.readAsDataURL(file);
}

// ─── Subir a SUPABASE ───
async function submitEvidence(day) {
    if (isLoading) return;
    
    const nameInput = document.getElementById(`name-${day}`);
    const msgInput = document.getElementById(`msg-${day}`);
    const fileInput = document.getElementById(`file-${day}`);
    
    const name = nameInput.value.trim();
    const msg = msgInput.value.trim();
    const file = fileInput.files[0];
    const preview = document.getElementById(`preview-${day}`);
    const hasImage = preview.style.display !== 'none';

    if (!name) {
        showToast('Por favor escribe tu nombre');
        nameInput.focus();
        return;
    }

    if (!hasImage && !msg) {
        showToast('Sube una foto o escribe un mensaje');
        return;
    }

    toggleLoading(true);

    try {
        localStorage.setItem('reto_user_name', name);
        let img_url = null;

        // 1. Subir a Supabase Storage (Bucket 'evidencias')
        if (file) {
            const fileExt = file.name.split('.').pop();
            const fileName = `${Date.now()}_${Math.random().toString(36).substring(2, 9)}.${fileExt}`;
            const filePath = `${fileName}`; // guardado en la raíz del bucket 'evidencias'

            const { data: uploadData, error: uploadError } = await supabaseClient.storage
                .from('evidencias')
                .upload(filePath, file);

            if (uploadError) throw new Error('Error al subir la imagen: ' + uploadError.message);

            // Obtener URL pública de la imagen
            const { data: publicUrlData } = supabaseClient.storage
                .from('evidencias')
                .getPublicUrl(filePath);
                
            img_url = publicUrlData.publicUrl;
        }

        // 2. Guardar en Base de Datos Supabase (Tabla 'evidencias')
        const { error: insertError } = await supabaseClient
            .from('evidencias')
            .insert([{ day: day, name: name, msg: msg, img_url: img_url }]);

        if (insertError) throw new Error('Error al guardar datos: ' + insertError.message);

        // 3. Reset form UI
        msgInput.value = '';
        preview.style.display = 'none';
        preview.src = '';
        document.getElementById(`placeholder-${day}`).style.display = '';
        document.getElementById(`upload-${day}`).classList.remove('has-image');
        fileInput.value = '';

        // 4. Recargar Feed Público
        await loadAllGalleries();
        showToast('¡Evidencia pública y compartida! 🎉');
        
    } catch (error) {
        console.error(error);
        showToast(error.message || 'Hubo un error de conexión');
    } finally {
        toggleLoading(false);
    }
}

// ─── Loading Overlay ───
function toggleLoading(show) {
    isLoading = show;
    const overlay = document.getElementById('loadingOverlay');
    if (overlay) overlay.classList.toggle('active', show);
}

// ─── Gallery Global Fetch ───
async function loadAllGalleries() {
    try {
        const { data, error } = await supabaseClient
            .from('evidencias')
            .select('*')
            .order('created_at', { ascending: false });

        if (error) throw error;
        
        window.allEvidencias = data || [];
        
        // Renderizar todos los días tras la descarga global
        for (let d = 1; d <= 5; d++) {
            renderGalleryUI(d);
        }
        updateStats();

    } catch(e) {
        console.error('Error al cargar feed público:', e);
    }
}

// Render UI Gallery
function renderGalleryUI(day) {
    const entries = window.allEvidencias.filter(e => e.day === day);
    const grid = document.getElementById(`gallery-${day}`);
    const empty = document.getElementById(`empty-${day}`);

    if (!grid) return;

    if (entries.length === 0) {
        grid.innerHTML = '';
        if (empty) empty.style.display = 'block';
        return;
    }

    if (empty) empty.style.display = 'none';

    grid.innerHTML = entries.map(entry => {
        const dateObj = new Date(entry.created_at);
        const timeStr = dateObj.toLocaleString('es-CO', {
            day: 'numeric', month: 'short',
            hour: '2-digit', minute: '2-digit'
        });

        const safeName = escapeHtml(entry.name);
        const safeMsg = escapeHtml(entry.msg || '');

        if (entry.img_url) {
            const rawUrl = entry.img_url;
            return `
                <div class="gallery-item" onclick="openLightbox('${rawUrl}', '${safeName}', '${safeMsg}')">
                    <img src="${rawUrl}" alt="Evidencia" loading="lazy">
                    <div class="gallery-item-info">
                        <div class="gallery-item-name">${safeName}</div>
                        ${safeMsg ? `<div class="gallery-item-msg">${safeMsg}</div>` : ''}
                        <div class="gallery-item-time">${timeStr}</div>
                    </div>
                </div>
            `;
        } else {
            return `
                <div class="gallery-item" style="display:flex; align-items:center;">
                    <div class="gallery-item-info" style="padding:1rem;">
                        <div class="gallery-item-name">${safeName}</div>
                        <div class="gallery-item-msg" style="-webkit-line-clamp: 4;">${safeMsg}</div>
                        <div class="gallery-item-time">${timeStr}</div>
                    </div>
                </div>
            `;
        }
    }).join('');
}

// ─── Stats Publicos ───
function updateStats() {
    let totalPhotos = 0;
    const participants = new Set();

    window.allEvidencias.forEach(e => {
        if (e.img_url) totalPhotos++;
        if (e.name) participants.add(e.name.toLowerCase());
    });

    const photosEl = document.getElementById('totalPhotos');
    const partEl = document.getElementById('totalParticipants');
    if (photosEl) animateNumber(photosEl, totalPhotos);
    if (partEl) animateNumber(partEl, participants.size);
}

function animateNumber(el, target) {
    const start = parseInt(el.textContent) || 0;
    if (start === target) return;
    const duration = 600;
    const startTime = performance.now();

    function update(time) {
        const elapsed = time - startTime;
        const progress = Math.min(elapsed / duration, 1);
        const ease = 1 - Math.pow(1 - progress, 3);
        el.textContent = Math.round(start + (target - start) * ease);
        if (progress < 1) requestAnimationFrame(update);
    }
    requestAnimationFrame(update);
}

// ─── Lightbox ───
function openLightbox(imgSrc, name, msg) {
    const lb = document.getElementById('lightbox');
    const lbImg = document.getElementById('lightbox-img');
    const lbInfo = document.getElementById('lightbox-info');
    if (!lb || !lbImg) return;

    lbImg.src = imgSrc;
    lbInfo.innerHTML = `<strong>${name}</strong>${msg ? '<br>' + msg : ''}`;
    lb.classList.add('active');
    document.body.style.overflow = 'hidden';
}

function closeLightbox() {
    const lb = document.getElementById('lightbox');
    if (lb) {
        lb.classList.remove('active');
        document.body.style.overflow = '';
    }
}

document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeLightbox();
});

// ─── Breathing Exercise ───
function toggleBreathing() {
    const btn = document.getElementById('breathBtn');
    const circle = document.getElementById('breathCircle');
    const text = document.getElementById('breathText');

    if (breathingActive) {
        breathingActive = false;
        clearInterval(breathingInterval);
        btn.textContent = 'Iniciar Ejercicio';
        circle.className = 'breath-circle';
        text.textContent = 'Iniciar';
        return;
    }

    breathingActive = true;
    btn.textContent = 'Detener';

    let phase = 0;
    const phases = [
        { class: 'inhale', text: 'Inhalar', duration: 4000 },
        { class: 'hold', text: 'Sostener', duration: 4000 },
        { class: 'exhale', text: 'Exhalar', duration: 4000 }
    ];

    function step() {
        if (!breathingActive) return;
        const p = phases[phase];
        circle.className = 'breath-circle ' + p.class;

        let sec = Math.round(p.duration / 1000);
        text.textContent = `${p.text} ${sec}`;
        const countdown = setInterval(() => {
            sec--;
            if (sec > 0) {
                text.textContent = `${p.text} ${sec}`;
            }
        }, 1000);

        breathingInterval = setTimeout(() => {
            clearInterval(countdown);
            phase = (phase + 1) % 3;
            step();
        }, p.duration);
    }
    step();
}

// ─── Toast ───
function showToast(message) {
    const toast = document.getElementById('toast');
    const msgEl = toast.querySelector('.toast-msg');
    if (msgEl) msgEl.textContent = message;
    toast.classList.add('show');
    setTimeout(() => toast.classList.remove('show'), 3000);
}

// ─── Helpers ───
function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}
