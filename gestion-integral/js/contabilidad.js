/* ============================================================
   MÓDULO CONTABILIDAD - SISTEMA DE GESTIÓN INTEGRAL (SGI)
   Archivo: gestion-integral/js/contabilidad.js
   v1.0 - Extraído de sgi.js v5.2

   Responsabilidades:
   - Control de acceso al panel de contabilidad (#abrirContabilidad)
   - Render del panel dentro de #contabilidadContainer:
     * Resumen: Ganancias Extras, Gastos, Balance
     * Listado de Ganancias Extras
     * Listado de Gastos

   REGLAS DE COEXISTENCIA CON sgi.js:
   - NO redeclara appState, showToast, showModal, closeModal,
     saveToLocalStorage, escapeHtml, formatNumber, generarId,
     usuarioActivo, contabilidadAutenticada.
   - Usa helpers defensivos y fallback si el DOM o el núcleo no
     están listos.
   - Expone en window las funciones del módulo (abrirContabilidad,
     renderContabilidad) sin pisar las que ya existan.
   ============================================================ */

(function () {
    'use strict';

    // ==================== HELPERS DEFENSIVOS ====================
    function _toast(msg, tipo) {
        if (typeof window.showToast === 'function') return window.showToast(msg, tipo);
        console.log('[contabilidad/toast]', tipo || 'info', msg);
    }
    function _escape(str) {
        if (typeof window.escapeHtml === 'function') return window.escapeHtml(str);
        if (str === null || str === undefined) return '';
        return String(str)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }
    function _formatNumber(n) {
        if (typeof window.formatNumber === 'function') return window.formatNumber(n);
        var num = Number(n);
        return isFinite(num) ? num.toFixed(2) : '0.00';
    }
    function _getState() {
        if (typeof window.appState === 'object' && window.appState !== null) {
            if (!window.appState.contabilidad || typeof window.appState.contabilidad !== 'object') {
                window.appState.contabilidad = { password: null, gananciasExtras: [], gastos: [] };
            }
            if (!Array.isArray(window.appState.contabilidad.gananciasExtras)) {
                window.appState.contabilidad.gananciasExtras = [];
            }
            if (!Array.isArray(window.appState.contabilidad.gastos)) {
                window.appState.contabilidad.gastos = [];
            }
            return window.appState;
        }
        console.warn('[contabilidad] appState no disponible; usando objeto temporal.');
        if (!window.appState) window.appState = {};
        if (!window.appState.contabilidad) {
            window.appState.contabilidad = { password: null, gananciasExtras: [], gastos: [] };
        }
        return window.appState;
    }
    function _puedeVerContabilidad() {
        // Lectura defensiva de las variables del núcleo (usuarioActivo y
        // contabilidadAutenticada son `let` en sgi.js, pero sgi.js las expone
        // implícitamente por el contexto global de la página).
        var usuario = window.usuarioActivo;
        if (!usuario || typeof usuario !== 'object') return false;
        if (usuario.puede_ver_contabilidad) return true;
        return !!window.contabilidadAutenticada;
    }

    // ==================== ABRIR CONTABILIDAD ====================
    /**
     * Cambia a la pestaña Contabilidad validando permisos.
     * Si el usuario no tiene permiso (y no se ha autenticado por contraseña),
     * muestra un toast de aviso y aborta.
     */
    function abrirContabilidad() {
        if (!_puedeVerContabilidad()) {
            _toast('⚠️ No tienes permiso para Contabilidad', 'warning');
            return;
        }
        if (typeof window.switchTab === 'function') {
            window.switchTab('contabilidad');
        } else {
            console.warn('[contabilidad] switchTab no disponible aún.');
        }
    }

    // ==================== RENDER CONTABILIDAD ====================
    function renderContabilidad() {
        var cont = document.getElementById('contabilidadContainer');
        if (!cont) return;

        var st = _getState();
        var c = st.contabilidad || { gananciasExtras: [], gastos: [] };

        var totalGanancias = (c.gananciasExtras || []).reduce(function (s, g) {
            return s + Number(g.monto || 0);
        }, 0);
        var totalGastos = (c.gastos || []).reduce(function (s, g) {
            return s + Number(g.monto || 0);
        }, 0);

        var gananciasHtml = (c.gananciasExtras || []).length
            ? c.gananciasExtras.map(function (g) {
                return '<li>' + _escape(g.descripcion || '') + ': Q ' + _formatNumber(g.monto || 0) + '</li>';
            }).join('')
            : '<li class="text-slate-400">Sin registros</li>';

        var gastosHtml = (c.gastos || []).length
            ? c.gastos.map(function (g) {
                return '<li>' + _escape(g.descripcion || '') + ': Q ' + _formatNumber(g.monto || 0) + '</li>';
            }).join('')
            : '<li class="text-slate-400">Sin registros</li>';

        cont.innerHTML = ''
            + '<h2 class="text-lg font-bold text-slate-800 mb-4">📊 Panel de Contabilidad</h2>'
            + '<div class="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">'
            +   '<div class="card"><p class="text-xs text-slate-500">Ganancias Extras</p><p class="text-xl font-bold text-success">Q ' + _formatNumber(totalGanancias) + '</p></div>'
            +   '<div class="card"><p class="text-xs text-slate-500">Gastos</p><p class="text-xl font-bold text-danger">Q ' + _formatNumber(totalGastos) + '</p></div>'
            +   '<div class="card"><p class="text-xs text-slate-500">Balance</p><p class="text-xl font-bold text-primary">Q ' + _formatNumber(totalGanancias - totalGastos) + '</p></div>'
            + '</div>'
            + '<div class="grid grid-cols-1 md:grid-cols-2 gap-4">'
            +   '<div class="card">'
            +     '<h3 class="font-semibold mb-2">➕ Ganancias Extras</h3>'
            +     '<ul class="text-sm text-slate-600 space-y-1">' + gananciasHtml + '</ul>'
            +   '</div>'
            +   '<div class="card">'
            +     '<h3 class="font-semibold mb-2">➖ Gastos</h3>'
            +     '<ul class="text-sm text-slate-600 space-y-1">' + gastosHtml + '</ul>'
            +   '</div>'
            + '</div>';
    }

    // ==================== EXPOSICIÓN GLOBAL ====================
    // Solo exponemos si NO existen ya en window (permite cargar en cualquier orden).
    var exports = {
        abrirContabilidad: abrirContabilidad,
        renderContabilidad: renderContabilidad
    };
    Object.keys(exports).forEach(function (k) {
        if (typeof window[k] !== 'function') {
            window[k] = exports[k];
        } else {
            console.log('[contabilidad] window.' + k + ' ya existía; se respeta.');
        }
    });

    // ==================== INICIALIZACIÓN DEFENSIVA ====================
    function _bootstrap() {
        try {
            var tabCont = document.getElementById('tab-contabilidad');
            var isVisible = tabCont && !tabCont.classList.contains('hidden');
            if (isVisible) renderContabilidad();
        } catch (e) {
            console.warn('[contabilidad] bootstrap warn:', e);
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', _bootstrap);
    } else {
        _bootstrap();
    }

    console.log('[contabilidad.js] Módulo Contabilidad cargado correctamente.');
})();