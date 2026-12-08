/* ============================================================
   SISTEMA DE GESTIÓN INTEGRAL - NÚCLEO (SGI)
   Archivo: gestion-integral/js/sgi.js
   v6.3 - Núcleo limpio + delegación a módulos js/<modulo>.js
          + helper centralizado esUsuarioAdministrador()
          + lectura de sesión desde sessionStorage ('sol_sesion_activa')
          + sincronización COMPLETA con sgi_estado_modulos (todas las claves)
          + integración del módulo Rifas (sincronización, permisos, render)

   Este archivo SOLO contiene:
   - Constantes y configuración
   - Estado global (appState) y variables de sesión
   - Utilidades (escapeHtml, formatNumber, generarId, showToast,
     confirmDelete, limpiarNumeroWhatsApp, enviarWhatsApp)
   - Persistencia (saveToLocalStorage, cargarEstadoInicial, Supabase)
   - Sesión / permisos (esUsuarioAdministrador, puedeCrearRifa,
     puedeGestionarRifas, cargarUsuarioActivo, renderIndicadorUsuario,
     aplicarPermisosUI, cambiarUsuario, cerrarSesion)
   - Navegación (toggleSidebar, initSidebar, switchTab, seleccionarDivision)
   - Orquestación (renderAll) y DOMContentLoaded

   La lógica de negocio vive en:
     ventas.js, clientes-clientesb2b.js, proveedores.js, bodega.js,
     herramientas.js, stock.js, kits.js, magwell-fresados-tacos.js,
     proyectos.js, tareas.js, contabilidad.js, maquinas.js,
     usuarios.js, configuracion.js, rifas.js
   ============================================================ */

// ==================== CLAVES DE STORAGE ====================
const STORAGE_KEY = 'sgi_appState_v3';
const STORAGE_KEY_V2 = 'sgi_appState_v2';
const STORAGE_BACKUP_KEY = 'sgi_appState_v2_backup';
const STORAGE_LEGACY_KEY = 'appState';
const STORAGE_DIR_HANDLE_KEY = 'sgi_backupDirName';
const STORAGE_HISTORY_KEY = 'sgi_backupHistory';
const STORAGE_SESSION_KEY = 'sgi_usuarioActivo';
const STORAGE_DIVISION_KEY = 'sgi_divisionActiva';
const STORAGE_SESION_SUPABASE_KEY = 'sol_sesion_activa';

// ==================== CLAVES SINCRONIZADAS CON SUPABASE ====================
/**
 * Lista canónica de claves de appState que se sincronizan con la nube
 * (tabla sgi_estado_modulos). Cualquier clave fuera de esta lista NO se
 * sube/baja automáticamente para evitar escrituras accidentales.
 */
const CLAVES_SINCRONIZADAS = [
    'ventas',
    'clientes',
    'clientesB2B',
    'proveedores',
    'bodega',
    'herramientas',
    'stock',
    'kits',
    'armas',
    'designs',
    'tacos',
    'proyectos',
    'tareas',
    'tareasCompletadasLog',
    'maquinas',
    'maquinasConfig',
    'usuarios',
    'contabilidad',
    'divisionActiva',
    'rifas'
];

// ==================== CONFIGURACIÓN Y ESTADO INICIAL ====================
const DIVISIONES_VENTAS = [
    'Sol Accesorios',
    'Sol System (Digital)',
    'Ingeniería Mecánica',
    'Sol Forestal',
    'Sol Creaciones'
];

const ESTADOS_SOL_ACCESORIOS = [
    'en cola para fresado',
    'en preparacion para fresado',
    'en fresado',
    'en postprocesado',
    'listo para la entrega',
    'enviado',
    'entregado'
];

const ESTADOS_FABRICACION_OTROS = [
    'pendiente',
    'en diseño',
    'en fabricación',
    'listo para la entrega',
    'enviado',
    'entregado',
    'cancelado'
];

const DEFINITIONS = {
    ventas: ESTADOS_SOL_ACCESORIOS,
    kits: ['a la espera de material', 'kit en preparacion', 'empuñadura en proceso de fabricación', 'empuñadura fabricada', 'kit enviado', 'kit recibido'],
    fresados: ['Diseño', 'CAM', 'Listo', 'no aplica'],
    tacos: ['Diseño', 'CAM', 'Listo', 'no aplica'],
    maquinas: [
        { id: 'creality_cr10', name: 'Creality CR10', status: 'Libre' },
        { id: 'elegoo_saturn3', name: 'Elegoo Saturn 3', status: 'Libre' },
        { id: 'cnc_twotree', name: 'CNC Two Tree', status: 'Libre' },
        { id: 'cnc_6040', name: 'CNC 6040', status: 'Libre' }
    ],
    defaultDesigns: ['Reload Master', 'Vorax', 'SlimGuard', 'Pro M'],
    couriers: ['Cargo Expreso', 'Forza', 'Guatex'],
    proveedores: []
};

const PESTANAS_SISTEMA = [
    { id: 'ventas', label: 'Ventas', icon: '💰' },
    { id: 'clientes', label: 'Clientes', icon: '👥' },
    { id: 'clientesB2B', label: 'Clientes B2B', icon: '🏢' },
    { id: 'proveedores', label: 'Proveedores', icon: '🚚' },
    { id: 'bodega', label: 'Bodega', icon: '📦' },
    { id: 'herramientas', label: 'Herramientas', icon: '🔧' },
    { id: 'stock', label: 'Stock', icon: '📊' },
    { id: 'kits', label: 'Kits', icon: '📦' },
    { id: 'fresados', label: 'Magwell Fresados', icon: '🔫' },
    { id: 'tacos', label: 'Accesorios Tácticos', icon: '⚔️' },
    { id: 'proyectos', label: 'Proyectos', icon: '🚀' },
    { id: 'tareas', label: 'Tareas Diarias', icon: '✅' },
    { id: 'maquinas', label: 'Máquinas', icon: '⚙️' },
    { id: 'rifas', label: 'Rifas', icon: '🎟️' },
    { id: 'usuarios', label: 'Usuarios', icon: '👤' },
    { id: 'configuracion', label: 'Configuración', icon: '⚙️' }
];

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

let appState = {
    ventas: [], kits: [], armas: [], designs: [], tacos: [], tareas: [],
    maquinas: [...DEFINITIONS.maquinas], tareasCompletadasLog: [],
    clientes: [], clientesB2B: [], couriers: [...DEFINITIONS.couriers],
    bodega: [], herramientas: [], stock: [],
    contabilidad: { password: null, gananciasExtras: [], gastos: [] },
    proyectos: [], proveedores: [], usuarios: [], maquinasConfig: [],
    rifas: [],
    divisionActiva: 'Sol Accesorios'
};

let timeTrackingInterval = null;
let contabilidadAutenticada = false;
let mostrarArchivados = false;
let mostrarVentasArchivadas = false;
let mostrarB2BArchivados = false;
let sidebarCollapsed = false;
let backupDirectoryHandle = null;
let usuarioActivo = null;
let divisionActiva = 'Sol Accesorios';

// ==================== UTILIDADES ====================
function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function formatNumber(n) {
    const num = Number(n);
    if (!isFinite(num)) return '0.00';
    return num.toFixed(2);
}
function generarId(prefijo) {
    return `${prefijo}_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;
}

// ==================== TOAST (ÚNICA FUENTE DE VERDAD) ====================
function showToast(msg, tipo) {
    const container = document.getElementById('toastContainer');
    if (!container) { console.log('[Toast]', msg); return; }
    const toast = document.createElement('div');
    toast.className = 'toast ' + (tipo || 'info');
    toast.textContent = msg;
    container.appendChild(toast);
    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transition = 'opacity 0.3s ease';
        setTimeout(() => toast.remove(), 300);
    }, 3500);
}
window.showToast = showToast;

function confirmDelete(mensaje, callbackNombre) {
    if (confirm(mensaje)) {
        if (typeof window[callbackNombre] === 'function') window[callbackNombre]();
        else if (typeof eval(callbackNombre) === 'function') eval(callbackNombre);
    }
}
window.confirmDelete = confirmDelete;

// ==================== MODAL GLOBAL ====================
function showModal(html) {
    const container = document.getElementById('modalContainer');
    const content = document.getElementById('modalContent');
    if (!container || !content) return;
    content.innerHTML = html;
    container.classList.remove('hidden');
}
function closeModal() {
    const container = document.getElementById('modalContainer');
    if (container) container.classList.add('hidden');
}
window.showModal = showModal;
window.closeModal = closeModal;

// ==================== WHATSAPP ====================
function limpiarNumeroWhatsApp(numero) {
    if (!numero) return null;
    let limpio = String(numero).replace(/[^0-9]/g, '');
    if (limpio.length === 8) limpio = '502' + limpio;
    if (limpio.length === 9 && limpio.startsWith('5')) limpio = '502' + limpio;
    return limpio;
}
function enviarWhatsApp(telefono, mensaje) {
    const numeroLimpio = limpiarNumeroWhatsApp(telefono);
    if (!numeroLimpio) { showToast('⚠️ Número inválido', 'warning'); return false; }
    const mensajeCompleto = `${mensaje}\n\n🔗 *Sistema de Gestión Integral*\n🙏 ¡Gracias por confiar en nosotros!`;
    const url = `https://wa.me/${numeroLimpio}?text=${encodeURIComponent(mensajeCompleto)}`;
    try {
        window.open(url, '_blank');
        showToast('📱 Abriendo WhatsApp...', 'success');
        return true;
    } catch (err) {
        console.error('❌ Error abriendo WhatsApp:', err);
        showToast('⚠️ No se pudo abrir WhatsApp', 'danger');
        return false;
    }
}
window.limpiarNumeroWhatsApp = limpiarNumeroWhatsApp;
window.enviarWhatsApp = enviarWhatsApp;

// ==================== PERSISTENCIA ====================
function saveToLocalStorage() {
    try {
        // Sincronizar la referencia única de appState en window
        window.appState = appState;
        const serializable = JSON.parse(JSON.stringify(appState));
        localStorage.setItem(STORAGE_KEY, JSON.stringify(serializable));
        sincronizarConSupabase();
    } catch (e) {
        console.warn('⚠️ Error guardando en localStorage:', e);
    }
}
window.saveToLocalStorage = saveToLocalStorage;

function cargarEstadoInicial() {
    const keys = [STORAGE_KEY, STORAGE_KEY_V2, STORAGE_LEGACY_KEY];
    for (const key of keys) {
        try {
            const raw = localStorage.getItem(key);
            if (!raw) continue;
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === 'object') {
                appState = Object.assign({}, appState, parsed);
                if (!Array.isArray(appState.usuarios)) appState.usuarios = [];
                if (!Array.isArray(appState.maquinasConfig)) appState.maquinasConfig = [];
                if (!Array.isArray(appState.proveedores)) appState.proveedores = [];
                if (!Array.isArray(appState.ventas)) appState.ventas = [];
                if (!Array.isArray(appState.clientes)) appState.clientes = [];
                if (!Array.isArray(appState.clientesB2B)) appState.clientesB2B = [];
                if (!Array.isArray(appState.bodega)) appState.bodega = [];
                if (!Array.isArray(appState.herramientas)) appState.herramientas = [];
                if (!Array.isArray(appState.stock)) appState.stock = [];
                if (!Array.isArray(appState.kits)) appState.kits = [];
                if (!Array.isArray(appState.armas)) appState.armas = [];
                if (!Array.isArray(appState.designs)) appState.designs = [];
                if (!Array.isArray(appState.tacos)) appState.tacos = [];
                if (!Array.isArray(appState.proyectos)) appState.proyectos = [];
                if (!Array.isArray(appState.tareas)) appState.tareas = [];
                if (!Array.isArray(appState.tareasCompletadasLog)) appState.tareasCompletadasLog = [];
                if (!Array.isArray(appState.rifas)) appState.rifas = [];
                if (!appState.divisionActiva) appState.divisionActiva = 'Sol Accesorios';
                if (!appState.contabilidad || typeof appState.contabilidad !== 'object') {
                    appState.contabilidad = { password: null, gananciasExtras: [], gastos: [] };
                }
                if (!Array.isArray(appState.contabilidad.gananciasExtras)) appState.contabilidad.gananciasExtras = [];
                if (!Array.isArray(appState.contabilidad.gastos)) appState.contabilidad.gastos = [];
                // Sincronizar referencia única
                window.appState = appState;
                console.log('[SGI] Estado cargado desde', key);
                return;
            }
        } catch (e) { console.warn('Error parseando', key, e); }
    }
    // Aunque no se haya cargado nada, garantizar la referencia en window
    window.appState = appState;
}
window.cargarEstadoInicial = cargarEstadoInicial;

// ==================== SUPABASE (BEST-EFFORT) ====================
/**
 * Sincroniza TODAS las claves de CLAVES_SINCRONIZADAS hacia
 * sgi_estado_modulos usando saveEstadoModulo de forma paralela.
 * No bloquea: usa Promise.allSettled para tolerar fallos parciales.
 */
async function sincronizarConSupabase() {
    if (!window.SGISupabase || !window.SGISupabase.isReady) return;
    if (typeof window.SGISupabase.saveEstadoModulo !== 'function') return;

    try {
        const tareas = CLAVES_SINCRONIZADAS.map(clave => {
            const valor = appState[clave];
            // No subir undefined; para arrays vacíos sí subimos (representa "vacío intencional")
            if (valor === undefined) return Promise.resolve(null);
            return window.SGISupabase.saveEstadoModulo(clave, valor);
        });
        const resultados = await Promise.allSettled(tareas);
        const fallos = resultados.filter(r => r.status === 'rejected');
        if (fallos.length > 0) {
            console.warn('[SGI] Sync Supabase: algunos módulos fallaron:', fallos.length);
        }
    } catch (e) {
        console.warn('[SGI] Sync Supabase falló (offline):', e);
    }
}

/**
 * Carga TODAS las claves presentes en sgi_estado_modulos y las aplica a
 * appState, respetando el tipo (array/objeto) y normalizando arrays
 * faltantes. Guarda en localStorage sin bucle infinito (no re-sube) y
 * dispara renderAll() si el DOM ya está listo.
 */
async function cargarDesdeSupabase() {
    if (!window.SGISupabase || !window.SGISupabase.isReady) return;
    if (typeof window.SGISupabase.fetchEstadoModulos !== 'function') return;

    try {
        const res = await window.SGISupabase.fetchEstadoModulos();
        if (!res.ok || !Array.isArray(res.data)) return;

        let huboCambios = false;

        res.data.forEach(fila => {
            if (!fila || typeof fila.clave !== 'string') return;
            const clave = fila.clave;
            if (CLAVES_SINCRONIZADAS.indexOf(clave) === -1) return; // ignorar claves no canónicas
            const datos = fila.datos;

            if (datos === null || datos === undefined) return;

            // Determinar tipo esperado según el estado actual
            const actual = appState[clave];

            if (Array.isArray(actual) || Array.isArray(datos)) {
                // Normalizar a array
                if (Array.isArray(datos)) {
                    appState[clave] = datos;
                } else {
                    // Si lo remoto no es array, pero se espera array, ignoramos
                    console.warn(`[SGI] Clave ${clave}: se esperaba array, se recibió otro tipo. Se ignora.`);
                    return;
                }
            } else if (clave === 'contabilidad') {
                // Objeto especial: normalizar estructura
                const base = { password: null, gananciasExtras: [], gastos: [] };
                if (datos && typeof datos === 'object') {
                    appState.contabilidad = Object.assign({}, base, datos);
                    if (!Array.isArray(appState.contabilidad.gananciasExtras)) appState.contabilidad.gananciasExtras = [];
                    if (!Array.isArray(appState.contabilidad.gastos)) appState.contabilidad.gastos = [];
                } else {
                    return;
                }
            } else if (clave === 'divisionActiva') {
                if (typeof datos === 'string' && datos.length > 0) {
                    appState.divisionActiva = datos;
                } else {
                    return;
                }
            } else {
                // Otros tipos: asignar tal cual
                appState[clave] = datos;
            }
            huboCambios = true;
        });

        // Sincronizar referencia única
        window.appState = appState;

        if (huboCambios) {
            // Persistir en localStorage SIN re-disparar subida (evita bucle)
            try {
                const serializable = JSON.parse(JSON.stringify(appState));
                localStorage.setItem(STORAGE_KEY, JSON.stringify(serializable));
            } catch (e) {
                console.warn('[SGI] No se pudo persistir tras cargar de Supabase:', e);
            }

            // Si el DOM ya está listo, refrescar la UI
            if (document.readyState !== 'loading' && typeof window.renderAll === 'function') {
                try { window.renderAll(); }
                catch (e) { console.warn('[SGI] renderAll tras carga Supabase:', e); }
            }
        }
    } catch (e) {
        console.warn('[SGI] Carga Supabase falló:', e);
    }
}

// ==================== HELPER CENTRALIZADO: ¿ES ADMINISTRADOR? ====================
/**
 * Única fuente de verdad para determinar si un usuario es administrador.
 * Reconoce como administrador (insensible a mayúsculas/espacios) cuando:
 *   - `rol` o `role` es 'admin', 'administrador' o 'administrator'
 *   - `id === 'admin_default'`
 *
 * @param {object|null|undefined} user Objeto de usuario (perfil).
 * @returns {boolean}
 */
function esUsuarioAdministrador(user) {
    if (!user || typeof user !== 'object') return false;

    if (String(user.id || '') === 'admin_default') return true;

    const rol = String(user.rol || user.role || '').trim().toLowerCase();
    return rol === 'admin' || rol === 'administrador' || rol === 'administrator';
}
window.esUsuarioAdministrador = esUsuarioAdministrador;

// ==================== PERMISOS DE RIFAS ====================
/**
 * Devuelve true si el usuario activo puede GESTIONAR rifas (ver la pestaña
 * de rifas, crear nuevas, editar números, etc.). Criterio:
 *   1) Es administrador (helper centralizado esUsuarioAdministrador).
 *   2) Tiene alguno de estos flags/permissions a true en el perfil:
 *        permisos_rifas, puede_crear_rifas, puede_gestionar_rifas
 *   3) Tiene 'rifas' o 'crear_rifa' dentro de pestanas_permitidas.
 *
 * @param {object} [user] Si no se pasa, usa window.usuarioActivo / usuarioActivo.
 * @returns {boolean}
 */
function puedeGestionarRifas(user) {
    const u = user || window.usuarioActivo || usuarioActivo;
    if (!u || typeof u !== 'object') return false;

    if (window.esUsuarioAdministrador(u)) return true;

    // Flags explícitos en el perfil
    if (u.permisos_rifas === true) return true;
    if (u.puede_crear_rifas === true) return true;
    if (u.puede_gestionar_rifas === true) return true;
    // Soportar también anidados en u.permisos por consistencia con index.html
    if (u.permisos && typeof u.permisos === 'object') {
        if (u.permisos.permisos_rifas === true) return true;
        if (u.permisos.puede_crear_rifas === true) return true;
        if (u.permisos.puede_gestionar_rifas === true) return true;
    }

    const permitidas = Array.isArray(u.pestanas_permitidas) ? u.pestanas_permitidas : [];
    return permitidas.indexOf('rifas') >= 0 || permitidas.indexOf('crear_rifa') >= 0;
}
window.puedeGestionarRifas = puedeGestionarRifas;

/**
 * Alias para compatibilidad semántica. Devuelve el mismo resultado que
 * puedeGestionarRifas; se expone aparte por si otros módulos / HTML
 * consultan específicamente el permiso de creación.
 */
function puedeCrearRifa(user) {
    return puedeGestionarRifas(user);
}
window.puedeCrearRifa = puedeCrearRifa;

// ==================== SESIÓN Y USUARIO ====================
/**
 * Carga el usuario activo con prioridad:
 *   1) sessionStorage['sol_sesion_activa']  (sesión Supabase normalizada en index.html)
 *   2) localStorage['sgi_usuarioActivo']    (legado / offline)
 *   3) Fallback admin_default
 *
 * Si el usuario resultante es administrador, se le aseguran todos los permisos
 * (pestañas, ramas, contabilidad y activo) para evitar que un perfil incompleto
 * bloquee la UI.
 */
function cargarUsuarioActivo() {
    let cargado = null;

    // 1) sessionStorage: sesión normalizada de Supabase (index.html)
    try {
        const rawSesion = sessionStorage.getItem(STORAGE_SESION_SUPABASE_KEY);
        if (rawSesion) {
            const parsed = JSON.parse(rawSesion);
            if (parsed && typeof parsed === 'object') {
                cargado = parsed;
            }
        }
    } catch (e) {
        console.warn('[SGI] No se pudo leer sessionStorage sol_sesion_activa:', e);
    }

    // 2) localStorage: sesión legada
    if (!cargado) {
        try {
            const rawLegacy = localStorage.getItem(STORAGE_SESSION_KEY);
            if (rawLegacy) {
                const parsed = JSON.parse(rawLegacy);
                if (parsed && typeof parsed === 'object') {
                    cargado = parsed;
                }
            }
        } catch (e) {
            console.warn('[SGI] No se pudo leer localStorage sgi_usuarioActivo:', e);
        }
    }

    // 3) Fallback: administrador por defecto
    if (!cargado) {
        cargado = {
            id: 'admin_default',
            nombre: 'Administrador',
            rol: 'admin',
            pestanas_permitidas: PESTANAS_SISTEMA.map(p => p.id),
            ramas_ventas: DIVISIONES_VENTAS.slice(),
            puede_ver_contabilidad: true,
            activo: true
        };
    }

    usuarioActivo = cargado;

    // Refuerzo de permisos para administradores (perfil incompleto no debe bloquear)
    if (window.esUsuarioAdministrador(usuarioActivo)) {
        usuarioActivo.pestanas_permitidas = PESTANAS_SISTEMA.map(p => p.id);
        usuarioActivo.ramas_ventas = DIVISIONES_VENTAS.slice();
        usuarioActivo.puede_ver_contabilidad = true;
        usuarioActivo.activo = true;
        if (!usuarioActivo.rol && !usuarioActivo.role) usuarioActivo.rol = 'admin';
    }

    // Sincronizar en window para que los módulos lo consulten
    window.usuarioActivo = usuarioActivo;

    renderIndicadorUsuario();
    aplicarPermisosUI();
}
window.cargarUsuarioActivo = cargarUsuarioActivo;

function renderIndicadorUsuario() {
    const nombreEl = document.getElementById('userName');
    const rolEl = document.getElementById('userRole');
    const avatarEl = document.getElementById('userAvatar');
    if (!usuarioActivo) return;
    const nombre = usuarioActivo.nombre || 'Usuario';
    if (nombreEl) nombreEl.textContent = nombre;
    if (rolEl) rolEl.textContent = (usuarioActivo.rol || usuarioActivo.role || 'operador').toUpperCase();
    if (avatarEl) {
        const iniciales = nombre.split(' ').map(w => w.charAt(0)).join('').substring(0, 2).toUpperCase();
        avatarEl.textContent = iniciales || 'SG';
    }
}
window.renderIndicadorUsuario = renderIndicadorUsuario;

function aplicarPermisosUI() {
    if (!usuarioActivo) return;
    const permitidas = usuarioActivo.pestanas_permitidas || PESTANAS_SISTEMA.map(p => p.id);
    PESTANAS_SISTEMA.forEach(p => {
        const btn = document.getElementById('btn-tab-' + p.id);
        if (!btn) return;
        btn.classList.toggle('hidden', !permitidas.includes(p.id));
    });
    const btnCont = document.getElementById('btn-tab-contabilidad');
    if (btnCont) btnCont.classList.toggle('hidden', !usuarioActivo.puede_ver_contabilidad);
    const divSelector = document.getElementById('divisionSelector');
    if (divSelector) {
        const ramas = usuarioActivo.ramas_ventas || DIVISIONES_VENTAS;
        divSelector.querySelectorAll('.division-btn').forEach(btn => {
            btn.classList.toggle('hidden', !ramas.includes(btn.dataset.division));
        });
        if (!ramas.includes(divisionActiva)) {
            divisionActiva = ramas[0] || DIVISIONES_VENTAS[0];
            seleccionarDivision(divisionActiva);
        }
    }
}
window.aplicarPermisosUI = aplicarPermisosUI;

/**
 * Cierra la sesión: limpia sessionStorage, localStorage, ejecuta signOut
 * en Supabase si está disponible y redirige a ./index.html
 */
async function cerrarSesion() {
    try { sessionStorage.removeItem(STORAGE_SESION_SUPABASE_KEY); } catch (e) {}
    try { localStorage.removeItem(STORAGE_SESSION_KEY); } catch (e) {}

    // signOut de Supabase si está disponible
    try {
        if (window.getSupabaseClient) {
            const supabase = window.getSupabaseClient();
            if (supabase && supabase.auth && typeof supabase.auth.signOut === 'function') {
                await supabase.auth.signOut();
            }
        }
    } catch (e) {
        console.warn('[SGI] Error en signOut Supabase:', e);
    }

    window.location.href = './index.html';
}
window.cerrarSesion = cerrarSesion;

function cambiarUsuario() {
    return window.cerrarSesion();
}
window.cambiarUsuario = cambiarUsuario;

// ==================== SIDEBAR ====================
function toggleSidebar() {
    const sidebar = document.getElementById('sidebar');
    const icon = document.getElementById('sidebarToggleIcon');
    if (!sidebar) return;
    if (window.innerWidth <= 768) {
        sidebar.classList.toggle('mobile-open');
        return;
    }
    sidebarCollapsed = !sidebarCollapsed;
    sidebar.classList.toggle('collapsed', sidebarCollapsed);
    if (icon) icon.style.transform = sidebarCollapsed ? 'rotate(180deg)' : 'rotate(0deg)';
    try { localStorage.setItem('sidebarCollapsed', sidebarCollapsed); } catch (e) {}
}
window.toggleSidebar = toggleSidebar;

function initSidebar() {
    let saved = null;
    try { saved = localStorage.getItem('sidebarCollapsed'); } catch (e) {}
    if (saved === 'true' && window.innerWidth > 768) {
        sidebarCollapsed = true;
        const sidebar = document.getElementById('sidebar');
        if (sidebar) sidebar.classList.add('collapsed');
        const icon = document.getElementById('sidebarToggleIcon');
        if (icon) icon.style.transform = 'rotate(180deg)';
    }
}
window.addEventListener('resize', () => {
    const sidebar = document.getElementById('sidebar');
    if (sidebar && window.innerWidth > 768) sidebar.classList.remove('mobile-open');
});

// ==================== DIVISIONES ====================
function seleccionarDivision(division) {
    divisionActiva = division;
    appState.divisionActiva = division;
    try { localStorage.setItem(STORAGE_DIVISION_KEY, division); } catch (e) {}
    document.querySelectorAll('.division-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.division === division);
    });
    // Delegar render de ventas al módulo si existe
    if (typeof window.renderVentas === 'function') {
        try { window.renderVentas(); } catch (e) { console.warn('[seleccionarDivision] renderVentas:', e); }
    }
}
window.seleccionarDivision = seleccionarDivision;

// ==================== SWITCHTAB (delegación a módulos) ====================
/**
 * Cambia la pestaña activa.
 * - Oculta TODAS las <section class="tab-content"> dentro de <main>.
 * - Muestra únicamente <main> #tab-<tabId> (la SECTION, no el botón).
 * - Marca el botón activo comparando .sidebar-btn[data-tab] con tabId.
 * - Delega el render al módulo dueño (si ya está cargado).
 */
function switchTab(tabId) {
    document.querySelectorAll('main .tab-content').forEach(el => el.classList.add('hidden'));
    const targetSection = document.querySelector('main #tab-' + tabId);
    if (targetSection) {
        targetSection.classList.remove('hidden');
    } else {
        console.warn(`[switchTab] No existe <main> #tab-${tabId}`);
    }

    document.querySelectorAll('.sidebar-btn[data-tab]').forEach(btn => {
        btn.classList.remove('bg-slate-800', 'text-white');
    });
    const activeBtn = document.querySelector(`.sidebar-btn[data-tab="${tabId}"]`);
    if (activeBtn) activeBtn.classList.add('bg-slate-800', 'text-white');

    // Delegación por módulo (con fallback seguro si aún no está cargado)
    const handlers = {
        'ventas':        'renderVentas',
        'clientes':      'renderClientes',
        'clientesB2B':   'renderClientesB2B',
        'proveedores':   'renderProveedores',
        'bodega':        'renderBodega',
        'herramientas':  'renderHerramientas',
        'stock':         'renderStock',
        'kits':          'renderKits',
        'fresados':      'renderFresados',
        'tacos':         'renderTacos',
        'proyectos':     'renderProyectos',
        'tareas':        'renderTareas',
        'maquinas':      'renderMaquinas',
        'rifas':         'renderRifas',
        'usuarios':      'renderUsuarios',
        'configuracion': 'renderConfiguracion',
        'contabilidad':  'renderContabilidad'
    };
    const fnName = handlers[tabId];
    if (!fnName) {
        console.warn('[SGI] switchTab: pestaña desconocida', tabId);
    } else if (typeof window[fnName] === 'function') {
        try { window[fnName](); }
        catch (e) {
            console.error(`[SGI] Error renderizando pestaña "${tabId}" via ${fnName}:`, e);
            showToast(`⚠️ Error cargando ${tabId}`, 'warning');
        }
    } else {
        console.warn(`[SGI] switchTab: "${fnName}" no disponible (módulo no cargado todavía)`);
    }

    if (typeof window.onTabChange === 'function') {
        try { window.onTabChange(tabId); } catch (e) { console.warn('[onTabChange]', e); }
    }
}
window.switchTab = switchTab;

// ==================== CONTABILIDAD (delegación segura) ====================
// El módulo contabilidad.js define su propio abrirContabilidad(). Este alias
// delega si está disponible, y si no, llama directamente a switchTab.
function abrirContabilidad() {
    if (typeof window.abrirContabilidadModulo === 'function') {
        return window.abrirContabilidadModulo();
    }
    if (!usuarioActivo?.puede_ver_contabilidad && !contabilidadAutenticada) {
        showToast('⚠️ No tienes permiso para Contabilidad', 'warning');
        return;
    }
    switchTab('contabilidad');
}
window.abrirContabilidad = abrirContabilidad;

// ==================== RENDER ALL (delegación) ====================
function renderAll() {
    const renders = [
        ['renderVentas', 'renderVentas'],
        ['renderClientes', 'renderClientes'],
        ['renderClientesB2B', 'renderClientesB2B'],
        ['renderProveedores', 'renderProveedores'],
        ['renderBodega', 'renderBodega'],
        ['renderHerramientas', 'renderHerramientas'],
        ['renderStock', 'renderStock'],
        ['renderKits', 'renderKits'],
        ['renderFresados', 'renderFresados'],
        ['renderTacos', 'renderTacos'],
        ['renderProyectos', 'renderProyectos'],
        ['renderTareas', 'renderTareas'],
        ['renderMaquinas', 'renderMaquinas'],
        ['renderRifas', 'renderRifas'],
        ['renderUsuarios', 'renderUsuarios'],
        ['renderConfiguracion', 'renderConfiguracion'],
        ['renderContabilidad', 'renderContabilidad']
    ];
    renders.forEach(([label, fnName]) => {
        if (typeof window[fnName] === 'function') {
            try { window[fnName](); }
            catch (e) { console.warn(`[renderAll] Error en ${label}:`, e); }
        } else {
            console.warn(`[renderAll] ${fnName} no disponible todavía (módulo no cargado).`);
        }
    });
    renderIndicadorUsuario();
    // Refrescar también permisos de UI al final de cada renderAll
    aplicarPermisosUI();
}
window.renderAll = renderAll;

// ==================== INICIALIZACIÓN ====================
document.addEventListener('DOMContentLoaded', async () => {
    try {
        const loading = document.getElementById('loadingOverlay');
        if (loading) loading.classList.remove('hidden');

        // 1) Estado / Sesión / Supabase
        cargarEstadoInicial();
        window.appState = appState; // referencia única garantizada
        cargarUsuarioActivo();
        initSidebar();
        try { await cargarDesdeSupabase(); } catch (e) { console.warn('Supabase no disponible', e); }

        // 2) Render completo (delegado a módulos ya cargados)
        renderAll();

        // 3) Pestaña inicial: 'ventas' o la primera permitida
        const permitidas = usuarioActivo?.pestanas_permitidas || PESTANAS_SISTEMA.map(p => p.id);
        const primera = permitidas.includes('ventas') ? 'ventas' : (permitidas[0] || 'ventas');
        switchTab(primera);

        if (loading) loading.classList.add('hidden');
        console.log('[SGI] Inicialización completa. Pestaña activa:', primera);
    } catch (e) {
        console.error('[SGI] Error en inicialización:', e);
        showToast('⚠️ Error inicializando el sistema', 'danger');
        const loading = document.getElementById('loadingOverlay');
        if (loading) loading.classList.add('hidden');
    }
});