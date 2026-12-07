/* ============================================================
   MÓDULO STOCK - SISTEMA DE GESTIÓN INTEGRAL (SGI)
   Archivo: gestion-integral/js/stock.js
   v1.0 - Extraído de sgi.js v5.2

   Responsabilidades:
   - Render de la tabla de accesorios en stock (con vínculo a venta
     preservado tal cual: campo `ventaId`).
   - Crear / editar / eliminar accesorio de stock (tipo, detalle,
     costo, stock). Si el registro ya tenía `ventaId` u otros campos
     extras, se preservan al editar.

   REGLAS DE COEXISTENCIA CON sgi.js:
   - NO redeclara appState, showToast, showModal, closeModal,
     saveToLocalStorage, escapeHtml, formatNumber, generarId.
   - Usa helpers defensivos y fallbacks si el DOM o el núcleo no
     están listos.
   - Expone en window las funciones del módulo (renderStock,
     openStockModal, guardarStock, eliminarStock) y un alias
     `saveStock` para compatibilidad con el HTML o código previo
     de sgi.js.
   ============================================================ */

(function () {
    'use strict';

    // ==================== HELPERS DEFENSIVOS ====================

    function _toast(msg, tipo) {
        if (typeof window.showToast === 'function') return window.showToast(msg, tipo);
        console.log('[stock/toast]', tipo || 'info', msg);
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

    function _generarId(prefijo) {
        if (typeof window.generarId === 'function') return window.generarId(prefijo);
        return prefijo + '_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6);
    }

    function _persistir() {
        if (typeof window.saveToLocalStorage === 'function') return window.saveToLocalStorage();
        if (typeof window.guardarEstado === 'function') return window.guardarEstado();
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

    function _getState() {
        if (typeof window.appState === 'object' && window.appState !== null) {
            if (!Array.isArray(window.appState.stock)) window.appState.stock = [];
            return window.appState;
        }
        console.warn('[stock] appState no disponible; usando objeto temporal.');
        if (!window.appState) window.appState = {};
        if (!Array.isArray(window.appState.stock)) window.appState.stock = [];
        return window.appState;
    }

    // ==================== RENDER STOCK ====================
    function renderStock() {
        var tbody = document.getElementById('stockTableBody');
        if (!tbody) return;

        var state = _getState();
        var lista = state.stock || [];

        if (!lista.length) {
            tbody.innerHTML = '<tr><td colspan="7" class="text-center py-8 text-slate-400">Sin accesorios en stock</td></tr>';
            return;
        }

        tbody.innerHTML = lista.map(function (s, i) {
            if (!s || typeof s !== 'object') return '';
            var ventaRef = s.ventaId
                ? '<span class="text-xs font-mono">#' + _escape(String(s.ventaId).slice(-4)) + '</span>'
                : '<span class="text-slate-400">-</span>';
            return ''
                + '<tr>'
                +   '<td class="px-4 py-3 text-xs text-slate-500">#' + (i + 1) + '</td>'
                +   '<td class="px-4 py-3">' + _escape(s.tipo || '') + '</td>'
                +   '<td class="px-4 py-3">' + _escape(s.detalle || '') + '</td>'
                +   '<td class="px-4 py-3">Q ' + _formatNumber(s.costo || 0) + '</td>'
                +   '<td class="px-4 py-3">' + Number(s.stock || 0) + '</td>'
                +   '<td class="px-4 py-3 text-center">' + ventaRef + '</td>'
                +   '<td class="px-4 py-3 text-center whitespace-nowrap">'
                +     '<button onclick="openStockModal(\'' + _escape(s.id) + '\')" class="text-slate-400 hover:text-primary p-1" title="Editar">✏️</button>'
                +     '<button onclick="eliminarStock(\'' + _escape(s.id) + '\')" class="text-slate-400 hover:text-danger p-1" title="Eliminar">🗑️</button>'
                +   '</td>'
                + '</tr>';
        }).join('');
    }

    // ==================== MODAL CREAR / EDITAR ACCESORIO ====================
    function openStockModal(id) {
        var state = _getState();
        var s = id
            ? (state.stock || []).find(function (x) { return String(x.id) === String(id); })
            : null;

        _showModal(''
            + '<form onsubmit="guardarStock(event, \'' + (id || '') + '\')" class="p-5">'
            +   '<h3 class="text-lg font-bold mb-4">' + (id ? '✏️ Editar' : '➕ Nuevo') + ' Accesorio</h3>'
            +   '<div class="space-y-3">'
            +     '<input type="text" name="tipo" required placeholder="Tipo" value="' + _escape(s && s.tipo || '') + '" class="w-full border rounded p-2 text-sm">'
            +     '<input type="text" name="detalle" placeholder="Detalle" value="' + _escape(s && s.detalle || '') + '" class="w-full border rounded p-2 text-sm">'
            +     '<input type="number" name="costo" placeholder="Costo" step="0.01" min="0" value="' + (s && s.costo !== undefined ? s.costo : 0) + '" class="w-full border rounded p-2 text-sm">'
            +     '<input type="number" name="stock" placeholder="Stock" step="any" min="0" value="' + (s && s.stock !== undefined ? s.stock : 0) + '" class="w-full border rounded p-2 text-sm">'
            +   '</div>'
            +   '<div class="mt-5 flex justify-end gap-2">'
            +     '<button type="button" onclick="closeModal()" class="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded">Cancelar</button>'
            +     '<button type="submit" class="px-4 py-2 text-sm bg-primary text-white rounded">Guardar</button>'
            +   '</div>'
            + '</form>'
        );
    }

    // ==================== GUARDAR ACCESORIO ====================
    /**
     * Renombrada de `saveStock` (en sgi.js) a `guardarStock`.
     * Se expone también `window.saveStock` (solo si no existe) para
     * compatibilidad con HTML/JS previos que usen `onsubmit="saveStock(...)"`.
     *
     * Preserva campos extras (por ejemplo `ventaId`, `stockVinculado`)
     * al editar un accesorio existente: solo actualiza tipo/detalle/costo/stock.
     */
    function guardarStock(e, id) {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();

        var state = _getState();
        var form = e && e.target ? e.target : null;
        if (!form) return;

        var data = Object.fromEntries(new FormData(form).entries());

        var payload = {
            tipo: (data.tipo || '').trim(),
            detalle: (data.detalle || '').trim(),
            costo: parseFloat(data.costo) || 0,
            stock: parseFloat(data.stock) || 0
        };

        if (!payload.tipo) {
            _toast('⚠️ El tipo es obligatorio', 'warning');
            return;
        }

        if (id) {
            var s = (state.stock || []).find(function (x) { return String(x.id) === String(id); });
            if (s) {
                // Preserva campos extra (ventaId, stockVinculado, createdAt, etc.)
                s.tipo = payload.tipo;
                s.detalle = payload.detalle;
                s.costo = payload.costo;
                s.stock = payload.stock;
                s.updatedAt = Date.now();
            }
        } else {
            state.stock.push({
                id: _generarId('stk'),
                tipo: payload.tipo,
                detalle: payload.detalle,
                costo: payload.costo,
                stock: payload.stock,
                ventaId: null,
                createdAt: Date.now()
            });
        }

        _persistir();
        renderStock();
        _closeModal();
        _toast('✅ Accesorio guardado', 'success');
    }

    // ==================== ELIMINAR ACCESORIO ====================
    function eliminarStock(id) {
        if (!id) return;
        if (!confirm('¿Eliminar accesorio?')) return;

        var state = _getState();
        state.stock = (state.stock || []).filter(function (x) {
            return String(x.id) !== String(id);
        });

        _persistir();
        renderStock();
    }

    // ==================== EXPOSICIÓN GLOBAL ====================
    // Solo exponemos si NO existen ya en window (permite cargar en cualquier orden).
    var exports = {
        renderStock: renderStock,
        openStockModal: openStockModal,
        guardarStock: guardarStock,
        eliminarStock: eliminarStock
    };
    Object.keys(exports).forEach(function (k) {
        if (typeof window[k] !== 'function') {
            window[k] = exports[k];
        } else {
            console.log('[stock] window.' + k + ' ya existía; se respeta.');
        }
    });

    // Alias de compatibilidad: si el HTML viejo usa saveStock(...)
    if (typeof window.saveStock !== 'function') {
        window.saveStock = guardarStock;
    }

    // ==================== INICIALIZACIÓN DEFENSIVA ====================
    function _bootstrap() {
        try {
            var tabStock = document.getElementById('tab-stock');
            var isVisible = tabStock && !tabStock.classList.contains('hidden');
            if (isVisible) renderStock();
        } catch (e) {
            console.warn('[stock] bootstrap warn:', e);
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', _bootstrap);
    } else {
        _bootstrap();
    }

    console.log('[stock.js] Módulo Stock cargado correctamente.');
})();