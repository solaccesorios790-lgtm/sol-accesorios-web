/* ============================================================
   MÓDULO CONFIGURACIÓN Y RESPALDOS - SGI
   Archivo: gestion-integral/js/configuracion.js
   v1.2 - Extraído de sgi.js v5.2 + acceso exclusivo Administrador
          + uso del helper centralizado window.esUsuarioAdministrador()

   Responsabilidades:
   - Render del panel de Configuración (#configuracionContainer)
   - Copia de seguridad (JSON descargable)
   - Restauración de copia (procesarArchivoRestauracion)
   - Selección de carpeta destino (showDirectoryPicker)
   - Historial de respaldos (localStorage)
   - Exportar a Excel (CSV de resumen)
   - Borrar todos los datos (confirmación explícita)

   RESTRICCIÓN: ÚNICAMENTE EL ROL ADMINISTRADOR puede acceder/ejecutar
   cualquiera de estas operaciones. Criterio principal:
   window.esUsuarioAdministrador(window.usuarioActivo).

   REGLAS DE COEXISTENCIA CON sgi.js:
   - NO redeclara appState, showToast, showModal, closeModal,
     saveToLocalStorage, escapeHtml, renderAll, ni las constantes
     de storage (STORAGE_KEY, etc.).
   - Lee las constantes y backupDirectoryHandle vía window con
     fallback local idéntico.
   - Expone en window las funciones del módulo sin pisar las que
     ya existan.
   ============================================================ */

(function () {
    'use strict';

    // ==================== HELPERS DEFENSIVOS ====================
    function _toast(msg, tipo) {
        if (typeof window.showToast === 'function') return window.showToast(msg, tipo);
        console.log('[configuracion/toast]', tipo || 'info', msg);
    }
    function _escape(str) {
        if (typeof window.escapeHtml === 'function') return window.escapeHtml(str);
        if (str === null || str === undefined) return '';
        return String(str)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }
    function _showModal(html) {
        if (typeof window.showModal === 'function') return window.showModal(html);
        var c = document.getElementById('modalContainer');
        var k = document.getElementById('modalContent');
        if (c && k) { k.innerHTML = html; c.classList.remove('hidden'); }
    }
    function _closeModal() {
        if (typeof window.closeModal === 'function') return window.closeModal();
        var c = document.getElementById('modalContainer');
        if (c) c.classList.add('hidden');
    }
    function _persistir() {
        if (typeof window.saveToLocalStorage === 'function') return window.saveToLocalStorage();
        if (typeof window.guardarEstado === 'function') return window.guardarEstado();
    }
    function _getState() {
        if (typeof window.appState === 'object' && window.appState !== null) return window.appState;
        console.warn('[configuracion] appState no disponible; usando objeto temporal.');
        if (!window.appState) window.appState = {};
        return window.appState;
    }
    function _renderAll() {
        if (typeof window.renderAll === 'function') return window.renderAll();
        if (typeof window.switchTab === 'function') {
            try { window.switchTab('configuracion'); } catch (e) { /* noop */ }
        }
    }

    // ==================== CLAVES DE STORAGE (fallback) ====================
    function _storageKeys() {
        return {
            KEY:     (typeof window.STORAGE_KEY === 'string') ? window.STORAGE_KEY : 'sgi_appState_v3',
            KEY_V2:  (typeof window.STORAGE_KEY_V2 === 'string') ? window.STORAGE_KEY_V2 : 'sgi_appState_v2',
            BACKUP:  (typeof window.STORAGE_BACKUP_KEY === 'string') ? window.STORAGE_BACKUP_KEY : 'sgi_appState_v2_backup',
            LEGACY:  (typeof window.STORAGE_LEGACY_KEY === 'string') ? window.STORAGE_LEGACY_KEY : 'appState',
            DIR:     (typeof window.STORAGE_DIR_HANDLE_KEY === 'string') ? window.STORAGE_DIR_HANDLE_KEY : 'sgi_backupDirName',
            HISTORY: (typeof window.STORAGE_HISTORY_KEY === 'string') ? window.STORAGE_HISTORY_KEY : 'sgi_backupHistory'
        };
    }

    // ==================== RESTRICCIÓN ADMINISTRADOR ====================
    /**
     * Devuelve true si el usuario activo es administrador.
     * Criterio principal: helper centralizado window.esUsuarioAdministrador.
     * Fallback local si el helper no está cargado.
     */
    function _esAdministrador() {
        var u = window.usuarioActivo;
        if (!u || typeof u !== 'object') return false;

        // Criterio principal: helper centralizado
        if (typeof window.esUsuarioAdministrador === 'function') {
            return window.esUsuarioAdministrador(u);
        }

        // Fallback local (misma lógica que el helper del núcleo)
        if (String(u.id || '') === 'admin_default') return true;
        var rol = String(u.rol || u.role || '').trim().toLowerCase();
        return rol === 'admin' || rol === 'administrador' || rol === 'administrator';
    }

    /**
     * Si no es administrador, muestra el aviso y devuelve false.
     * Uso: `if (!_requiereAdmin()) return;` al inicio de cada acción sensible.
     */
    function _requiereAdmin() {
        if (_esAdministrador()) return true;
        _toast('⛔ Acceso restringido únicamente al Administrador', 'warning');
        return false;
    }

    // ==================== RENDER CONFIGURACIÓN ====================
    function renderConfiguracion() {
        var cont = document.getElementById('configuracionContainer');
        if (!cont) return;

        if (!_esAdministrador()) {
            // Bloqueo visual + aviso. No se renderiza ningún control sensible.
            cont.innerHTML = ''
                + '<div class="config-card">'
                +   '<h3>⛔ Acceso Restringido</h3>'
                +   '<p>Esta sección (Configuración y Respaldos) es exclusiva del usuario <b>Administrador</b>.</p>'
                + '</div>';
            _toast('⛔ Acceso restringido únicamente al Administrador', 'warning');
            return;
        }

        cont.innerHTML = ''
            + '<div class="config-card">'
            +   '<h3>💾 Hacer Copia de Seguridad</h3>'
            +   '<p>Genera un archivo JSON con todos los datos del SGI.</p>'
            +   '<button class="config-btn primary" onclick="hacerCopiaDeSeguridad()">Descargar JSON</button>'
            + '</div>'
            + '<div class="config-card">'
            +   '<h3>♻️ Restablecer Copia</h3>'
            +   '<p>Carga un archivo JSON previamente exportado para restaurar el sistema.</p>'
            +   '<button class="config-btn neutral" onclick="document.getElementById(\'backupRestoreInput\').click()">Seleccionar archivo</button>'
            + '</div>'
            + '<div class="config-card">'
            +   '<h3>📁 Ubicación de Respaldos</h3>'
            +   '<p>Elige la carpeta donde se guardarán tus respaldos (si el navegador lo permite).</p>'
            +   '<button class="config-btn neutral" onclick="seleccionarUbicacionRespaldo()">Elegir ubicación</button>'
            + '</div>'
            + '<div class="config-card">'
            +   '<h3>🕓 Historial de Respaldos</h3>'
            +   '<p>Consulta los últimos respaldos realizados en este dispositivo.</p>'
            +   '<button class="config-btn neutral" onclick="verHistorialRespaldos()">Ver historial</button>'
            + '</div>'
            + '<div class="config-card">'
            +   '<h3>📊 Exportar a Excel</h3>'
            +   '<p>Descarga una hoja de cálculo con los módulos principales.</p>'
            +   '<button class="config-btn primary" onclick="exportarAExcel()">Exportar</button>'
            + '</div>'
            + '<div class="config-card">'
            +   '<h3>🗑️ Borrar Todos los Datos</h3>'
            +   '<p class="text-red-500">Esta acción elimina todos los datos locales del SGI. Requiere confirmación.</p>'
            +   '<button class="config-btn danger" onclick="confirmarBorrarTodo()">Borrar todo</button>'
            + '</div>';
    }

    // ==================== COPIA DE SEGURIDAD ====================
    function hacerCopiaDeSeguridad() {
        if (!_requiereAdmin()) return;
        try {
            var st = _getState();
            var payload = {
                exportedAt: new Date().toISOString(),
                version: 'v5.2',
                appState: JSON.parse(JSON.stringify(st))
            };
            var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
            var url = URL.createObjectURL(blob);
            var a = document.createElement('a');
            var stamp = new Date().toISOString().replace(/[:.]/g, '-');
            a.href = url;
            a.download = 'sgi-backup-' + stamp + '.json';
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
            registrarEnHistorial('Copia manual ' + stamp);
            _toast('💾 Copia de seguridad descargada', 'success');
        } catch (e) {
            console.error(e);
            _toast('⚠️ Error generando copia', 'danger');
        }
    }

    // ==================== RESTAURACIÓN ====================
    async function procesarArchivoRestauracion(file) {
        if (!_requiereAdmin()) return;
        try {
            var text = await file.text();
            var parsed = JSON.parse(text);
            var incoming = parsed.appState || parsed;
            if (!incoming || typeof incoming !== 'object') throw new Error('Formato inválido');
            if (!confirm('⚠️ Esto reemplazará los datos actuales. ¿Continuar?')) return;

            var current = (typeof window.appState === 'object' && window.appState !== null)
                ? window.appState
                : {};
            window.appState = Object.assign({}, current, incoming);

            _persistir();
            _renderAll();
            _toast('✅ Copia restaurada correctamente', 'success');
        } catch (e) {
            console.error(e);
            _toast('⚠️ Archivo de respaldo inválido', 'danger');
        }
    }

    // ==================== UBICACIÓN DE RESPALDOS ====================
    async function seleccionarUbicacionRespaldo() {
        if (!_requiereAdmin()) return;
        if (!('showDirectoryPicker' in window)) {
            _toast('⚠️ Tu navegador no soporta selección de carpeta', 'warning');
            return;
        }
        try {
            var handle = await window.showDirectoryPicker();
            window.backupDirectoryHandle = handle;
            var keys = _storageKeys();
            try { localStorage.setItem(keys.DIR, handle.name); } catch (e) {}
            _toast('📁 Carpeta seleccionada: ' + handle.name, 'success');
            registrarEnHistorial('Ubicación seleccionada: ' + handle.name);
        } catch (e) {
            if (e.name !== 'AbortError') {
                console.warn(e);
                _toast('⚠️ No se pudo seleccionar carpeta', 'warning');
            }
        }
    }

    // ==================== HISTORIAL ====================
    function registrarEnHistorial(entry) {
        try {
            var keys = _storageKeys();
            var raw = localStorage.getItem(keys.HISTORY);
            var list = raw ? JSON.parse(raw) : [];
            if (!Array.isArray(list)) list = [];
            list.push({ at: new Date().toISOString(), entry: entry });
            while (list.length > 50) list.shift();
            localStorage.setItem(keys.HISTORY, JSON.stringify(list));
        } catch (e) { /* silencioso */ }
    }

    function verHistorialRespaldos() {
        if (!_requiereAdmin()) return;
        var list = [];
        try {
            var keys = _storageKeys();
            var raw = localStorage.getItem(keys.HISTORY);
            list = raw ? JSON.parse(raw) : [];
            if (!Array.isArray(list)) list = [];
        } catch (e) {}
        _showModal(''
            + '<div class="p-5 max-h-[90vh] overflow-y-auto">'
            +   '<h3 class="text-lg font-bold mb-4">🕓 Historial de Respaldos</h3>'
            +   '<ul class="text-sm text-slate-600 space-y-1">'
            +     (list.length
                    ? list.slice().reverse().map(function (x) {
                        return '<li>' + _escape(new Date(x.at).toLocaleString()) + ' — ' + _escape(x.entry) + '</li>';
                    }).join('')
                    : '<li class="text-slate-400">Sin registros</li>')
            +   '</ul>'
            +   '<div class="mt-4 text-right">'
            +     '<button onclick="closeModal()" class="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded">Cerrar</button>'
            +   '</div>'
            + '</div>'
        );
    }

    // ==================== EXPORTAR A EXCEL (CSV) ====================
    function exportarAExcel() {
        if (!_requiereAdmin()) return;
        try {
            var st = _getState();
            var rows = [];
            rows.push(['Módulo', 'Registros']);
            Object.keys(st).forEach(function (k) {
                var v = st[k];
                if (Array.isArray(v)) rows.push([k, v.length]);
            });
            var csv = rows.map(function (r) {
                return r.map(function (c) {
                    return '"' + String(c).replace(/"/g, '""') + '"';
                }).join(',');
            }).join('\n');
            var blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
            var url = URL.createObjectURL(blob);
            var a = document.createElement('a');
            a.href = url;
            a.download = 'sgi-resumen-' + new Date().toISOString().slice(0, 10) + '.csv';
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
            _toast('📊 Exportación generada', 'success');
        } catch (e) {
            console.error(e);
            _toast('⚠️ Error exportando', 'danger');
        }
    }

    // ==================== BORRAR TODOS LOS DATOS ====================
    function confirmarBorrarTodo() {
        if (!_requiereAdmin()) return;
        var respuesta = prompt('Escribe "BORRAR" en mayúsculas para confirmar la eliminación total:');
        if (respuesta !== 'BORRAR') { _toast('Cancelado', 'info'); return; }
        try {
            var keys = _storageKeys();
            [keys.KEY, keys.KEY_V2, keys.BACKUP, keys.LEGACY].forEach(function (k) {
                localStorage.removeItem(k);
            });
            var maquinasDef = (window.DEFINITIONS && Array.isArray(window.DEFINITIONS.maquinas))
                ? window.DEFINITIONS.maquinas.slice()
                : [
                    { id: 'creality_cr10', name: 'Creality CR10', status: 'Libre' },
                    { id: 'elegoo_saturn3', name: 'Elegoo Saturn 3', status: 'Libre' },
                    { id: 'cnc_twotree', name: 'CNC Two Tree', status: 'Libre' },
                    { id: 'cnc_6040', name: 'CNC 6040', status: 'Libre' }
                ];
            var couriersDef = (window.DEFINITIONS && Array.isArray(window.DEFINITIONS.couriers))
                ? window.DEFINITIONS.couriers.slice()
                : ['Cargo Expreso', 'Forza', 'Guatex'];

            window.appState = {
                ventas: [], kits: [], armas: [], designs: [], tacos: [], tareas: [],
                maquinas: maquinasDef, tareasCompletadasLog: [],
                clientes: [], clientesB2B: [], couriers: couriersDef,
                bodega: [], herramientas: [], stock: [],
                contabilidad: { password: null, gananciasExtras: [], gastos: [] },
                proyectos: [], proveedores: [], usuarios: [], maquinasConfig: [],
                divisionActiva: 'Sol Accesorios'
            };
            _persistir();
            _renderAll();
            _toast('🗑️ Todos los datos fueron eliminados', 'success');
        } catch (e) {
            console.error(e);
            _toast('⚠️ Error al borrar datos', 'danger');
        }
    }

    // ==================== EXPOSICIÓN GLOBAL ====================
    var exports = {
        renderConfiguracion: renderConfiguracion,
        hacerCopiaDeSeguridad: hacerCopiaDeSeguridad,
        procesarArchivoRestauracion: procesarArchivoRestauracion,
        seleccionarUbicacionRespaldo: seleccionarUbicacionRespaldo,
        registrarEnHistorial: registrarEnHistorial,
        verHistorialRespaldos: verHistorialRespaldos,
        exportarAExcel: exportarAExcel,
        confirmarBorrarTodo: confirmarBorrarTodo,
        esAdministrador: _esAdministrador
    };
    Object.keys(exports).forEach(function (k) {
        if (typeof window[k] !== 'function') {
            window[k] = exports[k];
        } else {
            console.log('[configuracion] window.' + k + ' ya existía; se respeta.');
        }
    });

    // ==================== INICIALIZACIÓN DEFENSIVA ====================
    function _bootstrap() {
        try {
            var tabConf = document.getElementById('tab-configuracion');
            var isVisible = tabConf && !tabConf.classList.contains('hidden');
            if (isVisible) renderConfiguracion();
        } catch (e) {
            console.warn('[configuracion] bootstrap warn:', e);
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', _bootstrap);
    } else {
        _bootstrap();
    }

    console.log('[configuracion.js] Módulo Configuración y Respaldos (Admin-only) cargado correctamente.');
})();