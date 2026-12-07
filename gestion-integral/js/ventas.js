/* ============================================================
   MÓDULO VENTAS - SISTEMA DE GESTIÓN INTEGRAL (SGI)
   Archivo: gestion-integral/js/ventas.js
   v1.0 - Extraído de sgi.js v5.2

   Responsabilidades:
   - Selección de división de venta (Sol Accesorios, Sol System, etc.)
   - Tabla principal de ventas activas por división
   - Tabla de ventas entregadas/archivadas
   - Modal de creación/edición de venta (con ítems múltiples)
   - Modal de selección rápida de cliente para venta
   - Notificaciones WhatsApp (ítem y resumen)
   - Estados por ítem, número de guía, restaurar, eliminar
   - Vínculo con tareas diarias (delegando en sendToDailyTasks del núcleo)

   REGLAS DE COEXISTENCIA CON sgi.js:
   - NO redeclara appState, showToast, showModal, closeModal,
     saveToLocalStorage, renderTareas, sendToDailyTasks, generarId,
     escapeHtml, formatNumber, DIVISIONES_VENTAS, ESTADOS_*.
   - Usa helpers defensivos (getters/setters) para leer y escribir
     divisionActiva y mostrarVentasArchivadas que viven en sgi.js
     como `let`. Si sgi.js ya cargó, se respeta su valor; si no,
     usa fallback local hasta que sgi.js lo defina.
   - Expone en window todas las funciones de Ventas para que
     sgi.js/switchTab/renderAll las invoquen sin romperse.
   ============================================================ */

(function () {
    'use strict';

    // ==================== FALLBACKS LOCALES ====================
    // Valores usados SOLO si sgi.js aún no cargó o no definió el global.
    var _divisionFallback = 'Sol Accesorios';
    var _mostrarArchivadasFallback = false;

    // ==================== HELPERS DEFENSIVOS ====================

    function _toast(msg, tipo) {
        if (typeof window.showToast === 'function') return window.showToast(msg, tipo);
        console.log('[ventas/toast]', tipo || 'info', msg);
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
    }

    function _getState() {
        if (typeof window.appState === 'object' && window.appState !== null) {
            if (!Array.isArray(window.appState.ventas)) window.appState.ventas = [];
            return window.appState;
        }
        // Fallback mínimo (no debería ocurrir si sgi.js cargó antes)
        console.warn('[ventas] appState no disponible; usando objeto temporal.');
        if (!window.appState) window.appState = {};
        if (!Array.isArray(window.appState.ventas)) window.appState.ventas = [];
        if (!Array.isArray(window.appState.tareas)) window.appState.tareas = [];
        return window.appState;
    }

    /**
     * GETTER/SETTER defensivo de `divisionActiva`.
     * sgi.js la declara con `let divisionActiva`. Como `let` NO crea
     * propiedad en window, sgi.js la re-expone vía
     *   window.seleccionarDivision(...)  (que sí sincroniza appState)
     * y también actualiza `window.appState.divisionActiva`.
     * Leemos el valor desde appState para no romper.
     * Cuando sgi.js carga, su `let` es la fuente real, pero para este
     * módulo usamos appState.divisionActiva (fuente persistida).
     */
    function getDivisionActiva() {
        var state = _getState();
        if (state && typeof state.divisionActiva === 'string' && state.divisionActiva) {
            return state.divisionActiva;
        }
        return _divisionFallback;
    }

    function setDivisionActiva(division) {
        var state = _getState();
        state.divisionActiva = division;
        _divisionFallback = division;
        // Si sgi.js expone un setter seguro, delegamos para que su `let` se actualice.
        if (typeof window.seleccionarDivision === 'function' && window.seleccionarDivision !== seleccionarDivision) {
            try { window.seleccionarDivision(division); return; } catch (e) { /* ignorar */ }
        }
    }

    /**
     * GETTER/SETTER defensivo de `mostrarVentasArchivadas`.
     * sgi.js declara `let mostrarVentasArchivadas`. Como no es global
     * accesible, mantenemos el estado en este módulo (solo lo usa
     * toggleVentasArchivadas/renderVentas aquí). Si sgi.js expone
     * `window.mostrarVentasArchivadas`, lo usamos.
     */
    function getMostrarArchivadas() {
        if (typeof window.mostrarVentasArchivadas === 'boolean') return window.mostrarVentasArchivadas;
        return _mostrarArchivadasFallback;
    }
    function setMostrarArchivadas(v) {
        _mostrarArchivadasFallback = !!v;
        try { window.mostrarVentasArchivadas = !!v; } catch (e) {}
    }

    // ==================== DIVISIONES ====================
    /**
     * Selecciona la división activa y re-renderiza ventas.
     * NOTA: sgi.js ya tiene `seleccionarDivision` que hace lo mismo y
     * también sincroniza su `let` interno + localStorage. Este módulo
     * la delega para no duplicar. Si por alguna razón no existe (por
     * orden de carga), se registra aquí como fallback.
     */
    function seleccionarDivision(division) {
        // Delegar al núcleo si existe (evita divergencia con `let`)
        if (typeof window.seleccionarDivision === 'function' && window.seleccionarDivision !== seleccionarDivision) {
            window.seleccionarDivision(division);
            // Refuerzo: re-render por si el núcleo no lo hace tras cambiar
            renderVentas();
            return;
        }
        // Fallback (raro): mantener aquí
        setDivisionActiva(division);
        try { localStorage.setItem('sgi_divisionActiva', division); } catch (e) {}
        var btns = document.querySelectorAll('.division-btn');
        for (var i = 0; i < btns.length; i++) {
            btns[i].classList.toggle('active', btns[i].dataset.division === division);
        }
        renderVentas();
    }

    // ==================== VENTAS - UTILIDADES ====================
    function ventaCompletamenteEntregada(venta) {
        if (!venta || typeof venta !== 'object') return false;
        if (!Array.isArray(venta.items) || venta.items.length === 0) return venta.estado === 'entregado';
        return venta.items.every(function (i) { return i && i.estado === 'entregado'; });
    }

    function obtenerEstadosVenta() {
        var estados = getDivisionActiva() === 'Sol Accesorios'
            ? (window.ESTADOS_SOL_ACCESORIOS || [
                'en cola para fresado',
                'en preparacion para fresado',
                'en fresado',
                'en postprocesado',
                'listo para la entrega',
                'enviado',
                'entregado'
              ])
            : (window.ESTADOS_FABRICACION_OTROS || [
                'pendiente',
                'en diseño',
                'en fabricación',
                'listo para la entrega',
                'enviado',
                'entregado',
                'cancelado'
              ]);
        return estados;
    }

    // ==================== VENTAS - RENDER PRINCIPAL ====================
    function renderVentas() {
        var tbody = document.getElementById('ventasTableBody');
        if (!tbody) return;

        var state = _getState();
        var divisionActiva = getDivisionActiva();

        var ventasDivision = (state.ventas || []).filter(function (v) {
            return (v.division || 'Sol Accesorios') === divisionActiva;
        });
        var activas = ventasDivision.filter(function (v) { return !ventaCompletamenteEntregada(v); });
        var archivadas = ventasDivision.filter(function (v) { return ventaCompletamenteEntregada(v); });

        var countEl = document.getElementById('ventasArchivadasCount');
        if (countEl) countEl.textContent = archivadas.length;

        if (activas.length === 0) {
            tbody.innerHTML = '<tr><td colspan="12" class="text-center py-8 text-slate-400">No hay ventas activas en ' + _escape(divisionActiva) + '</td></tr>';
        } else {
            var estados = obtenerEstadosVenta();
            tbody.innerHTML = activas.map(function (v, index) {
                var telefonos = [];
                if (v.telefono1) telefonos.push(v.telefono1);
                if (v.telefono2) telefonos.push(v.telefono2);

                var total = (v.items || []).reduce(function (s, it) {
                    return s + Number(it.costo || 0) * Number(it.cantidad || 1);
                }, 0);

                var itemsHtml = (v.items || []).map(function (item) {
                    return ''
                        + '<div class="text-xs border-b border-slate-100 last:border-b-0 py-1">'
                        +   '<div class="flex justify-between gap-2">'
                        +     '<span class="font-medium text-slate-700 truncate">'
                        +       _escape(item.tipo || 'Producto')
                        +       (item.detalle ? ' - ' + _escape(item.detalle) : '')
                        +       (item.cantidad > 1 ? ' (x' + item.cantidad + ')' : '')
                        +     '</span>'
                        +     '<button onclick="enviarNotificacionItemVenta(\'' + v.id + '\', \'' + item.id + '\', 1)" class="text-whatsapp text-xs">💬</button>'
                        +   '</div>'
                        +   '<select onchange="updateVentaItemEstado(\'' + v.id + '\', \'' + item.id + '\', this.value)" class="text-[10px] border rounded p-0.5 w-full mt-1">'
                        +     estados.map(function (s) {
                                    return '<option ' + (item.estado === s ? 'selected' : '') + ' value="' + s + '">' + s + '</option>';
                              }).join('')
                        +   '</select>'
                        + '</div>';
                }).join('') || '<span class="text-xs text-slate-400">Sin ítems</span>';

                return ''
                    + '<tr class="hover:bg-slate-50 align-top">'
                    +   '<td class="px-4 py-3 text-slate-500 text-xs">#' + (activas.length - index) + '</td>'
                    +   '<td class="px-4 py-3 font-medium text-slate-800">' + _escape(v.nombre) + '</td>'
                    +   '<td class="px-4 py-3 text-xs text-slate-600">' + (telefonos.map(function (t) { return '📞 ' + _escape(t); }).join('<br>') || '-') + '</td>'
                    +   '<td class="px-4 py-3 text-slate-600 text-xs">' + _escape(v.direccion || '') + '</td>'
                    +   '<td class="px-4 py-3 max-w-xs">' + itemsHtml + '</td>'
                    +   '<td class="px-4 py-3 font-medium text-slate-700">Q ' + _formatNumber(total) + '</td>'
                    +   '<td class="px-4 py-3 text-xs">' + _escape(v.estado || '') + '</td>'
                    +   '<td class="px-4 py-3 text-xs">'
                    +     (['listo para la entrega', 'listo para enviar', 'enviado'].indexOf(v.estado) >= 0
                            ? '<input type="text" value="' + _escape(v.numeroGuia || '') + '" placeholder="No. Guía" onblur="guardarNumeroGuia(\'' + v.id + '\', this.value)" class="numero-guia-input w-24 text-xs border rounded px-2 py-1">'
                            : '<span class="text-slate-400">-</span>')
                    +   '</td>'
                    +   '<td class="px-4 py-3 text-xs">' + _escape(v.courier || '-') + '</td>'
                    +   '<td class="px-4 py-3 text-center">'
                    +     (telefonos.length
                            ? '<button onclick="enviarNotificacionResumenVenta(\'' + v.id + '\', 1)" class="bg-whatsapp text-white text-[10px] px-2 py-0.5 rounded-full">📋 Resumen</button>'
                            : '-')
                    +   '</td>'
                    +   '<td class="px-4 py-3 text-center">'
                    +     '<button onclick="sendToDailyTasks(\'ventas\', \'' + v.id + '\', \'' + _escape(v.nombre) + ' - Venta\')" class="text-slate-400 hover:text-primary">➕</button>'
                    +   '</td>'
                    +   '<td class="px-4 py-3 text-center whitespace-nowrap">'
                    +     '<button onclick="editarVenta(\'' + v.id + '\')" class="edit-btn text-slate-400 hover:text-blue-600 p-1">✏️</button>'
                    +     '<button onclick="eliminarVenta(\'' + v.id + '\')" class="delete-btn text-slate-400 hover:text-danger p-1">🗑️</button>'
                    +   '</td>'
                    + '</tr>';
            }).join('');
        }
        renderVentasArchivadas(archivadas);
    }

    function renderVentasArchivadas(archivadas) {
        var container = document.getElementById('ventasArchivadasContainer');
        if (!container) return;

        if (!archivadas || archivadas.length === 0) {
            container.innerHTML = '<div class="text-center py-8 text-slate-400">No hay ventas archivadas</div>';
            return;
        }

        var html = ''
            + '<table class="min-w-full divide-y divide-slate-200">'
            +   '<thead class="bg-slate-50 text-xs text-slate-500 uppercase tracking-wider text-left">'
            +     '<tr>'
            +       '<th class="px-4 py-3">No.</th>'
            +       '<th class="px-4 py-3">Nombre</th>'
            +       '<th class="px-4 py-3">Ítems</th>'
            +       '<th class="px-4 py-3">Costo</th>'
            +       '<th class="px-4 py-3">No. Guía</th>'
            +       '<th class="px-4 py-3">Courier</th>'
            +       '<th class="px-4 py-3 text-center">Acciones</th>'
            +     '</tr>'
            +   '</thead>'
            +   '<tbody class="bg-white divide-y divide-slate-200 text-sm">';

        var sorted = archivadas.slice().sort(function (a, b) {
            return (b.completedAt || 0) - (a.completedAt || 0);
        });

        sorted.forEach(function (v, i) {
            var total = (v.items || []).reduce(function (s, it) {
                return s + Number(it.costo || 0) * Number(it.cantidad || 1);
            }, 0);
            var itemsTxt = (v.items || []).map(function (it) {
                return '• ' + _escape(it.tipo || 'Producto') + (it.detalle ? ' - ' + _escape(it.detalle) : '');
            }).join('<br>') || 'Sin ítems';

            html += ''
                + '<tr class="hover:bg-slate-50 venta-archivada align-top">'
                +   '<td class="px-4 py-3 text-slate-500 text-xs">#' + (i + 1) + '</td>'
                +   '<td class="px-4 py-3 font-medium text-slate-800">' + _escape(v.nombre) + '</td>'
                +   '<td class="px-4 py-3 text-xs">' + itemsTxt + '</td>'
                +   '<td class="px-4 py-3 font-medium">Q ' + _formatNumber(total) + '</td>'
                +   '<td class="px-4 py-3 text-xs font-mono">' + _escape(v.numeroGuia || '-') + '</td>'
                +   '<td class="px-4 py-3 text-xs">' + _escape(v.courier || '-') + '</td>'
                +   '<td class="px-4 py-3 text-center whitespace-nowrap">'
                +     '<button onclick="restaurarVenta(\'' + v.id + '\')" class="text-success hover:text-green-600 p-1">↩️</button>'
                +     '<button onclick="eliminarVenta(\'' + v.id + '\')" class="delete-btn text-slate-400 hover:text-danger p-1">🗑️</button>'
                +   '</td>'
                + '</tr>';
        });

        html += '</tbody></table>';
        container.innerHTML = html;
    }

    function toggleVentasArchivadas() {
        setMostrarArchivadas(!getMostrarArchivadas());
        var container = document.getElementById('ventasArchivadasContainer');
        var text = document.getElementById('toggleVentasArchivadasText');
        if (container && text) {
            container.classList.toggle('hidden', !getMostrarArchivadas());
            text.textContent = getMostrarArchivadas() ? 'Ocultar' : 'Mostrar';
        }
    }

    // ==================== VENTAS - ACCIONES ====================
    function restaurarVenta(id) {
        var state = _getState();
        var venta = state.ventas.find(function (v) { return v.id === id; });
        if (!venta) return;
        (venta.items || []).forEach(function (it) {
            if (it.estado === 'entregado') it.estado = 'enviado';
        });
        venta.estado = 'enviado';
        venta.completedAt = null;
        _persistir();
        renderVentas();
        _toast('↩️ Venta restaurada', 'success');
    }

    function updateVentaItemEstado(ventaId, itemId, newStatus) {
        var state = _getState();
        var venta = state.ventas.find(function (v) { return v.id === ventaId; });
        if (!venta) return;
        var item = (venta.items || []).find(function (i) { return i.id === itemId; });
        if (!item) return;

        var estados = obtenerEstadosVenta();
        if (estados.indexOf(newStatus) < 0) {
            _toast('⚠️ Estado no válido', 'warning');
            renderVentas();
            return;
        }

        var oldStatus = item.estado;
        item.estado = newStatus;

        var unicos = [];
        (venta.items || []).forEach(function (i) {
            if (unicos.indexOf(i.estado) < 0) unicos.push(i.estado);
        });
        if (unicos.length === 1) venta.estado = unicos[0];
        if (ventaCompletamenteEntregada(venta)) venta.completedAt = Date.now();

        _persistir();
        renderVentas();

        if (oldStatus !== newStatus && newStatus !== 'entregado' && (venta.telefono1 || venta.telefono2)) {
            if (confirm('¿Notificar al cliente que "' + item.tipo + '" pasó a "' + newStatus + '"?')) {
                enviarNotificacionItemVenta(ventaId, itemId, 1);
            }
        }
    }

    function guardarNumeroGuia(id, numeroGuia) {
        var state = _getState();
        var venta = state.ventas.find(function (v) { return v.id === id; });
        if (!venta) return;
        venta.numeroGuia = numeroGuia;
        _persistir();
        renderVentas();
        _toast('Número de guía guardado: ' + numeroGuia, 'success');
    }

    function eliminarVenta(id) {
        // Reutilizamos confirmDelete del núcleo si existe
        if (typeof window.confirmDelete === 'function') {
            window.confirmDelete('¿Eliminar esta venta?', "eliminarVentaConfirm('" + id + "')");
            return;
        }
        if (confirm('¿Eliminar esta venta?')) eliminarVentaConfirm(id);
    }

    function eliminarVentaConfirm(id) {
        var state = _getState();
        state.ventas = (state.ventas || []).filter(function (v) { return v.id !== id; });
        state.tareas = (state.tareas || []).filter(function (t) {
            return !(t.linkedRef && t.linkedRef.collection === 'ventas' && t.linkedRef.itemId === id);
        });
        _persistir();
        renderVentas();
        if (typeof window.renderTareas === 'function') {
            try { window.renderTareas(); } catch (e) { console.warn('[ventas] renderTareas falló:', e); }
        }
        _toast('Venta eliminada', 'success');
    }

    // ==================== NOTIFICACIONES WHATSAPP ====================
    function enviarNotificacionItemVenta(ventaId, itemId, tipo) {
        var state = _getState();
        var v = state.ventas.find(function (x) { return x.id === ventaId; });
        if (!v) return;
        var item = (v.items || []).find(function (i) { return i.id === itemId; });
        if (!item) return;
        var tel = v.telefono1 || v.telefono2;
        if (!tel) { _toast('⚠️ Cliente sin teléfono', 'warning'); return; }
        var msg = 'Hola ' + v.nombre + ', tu pedido "' + item.tipo + '"' +
                  (item.detalle ? ' - ' + item.detalle : '') +
                  ' cambió de estado a: *' + item.estado + '*';
        if (typeof window.enviarWhatsApp === 'function') {
            window.enviarWhatsApp(tel, msg);
        } else {
            _toast('⚠️ enviarWhatsApp no disponible', 'warning');
        }
    }

    function enviarNotificacionResumenVenta(ventaId, tipo) {
        var state = _getState();
        var v = state.ventas.find(function (x) { return x.id === ventaId; });
        if (!v) return;
        var tel = v.telefono1 || v.telefono2;
        if (!tel) { _toast('⚠️ Cliente sin teléfono', 'warning'); return; }
        var lineas = (v.items || []).map(function (it) {
            return '• ' + it.tipo + (it.detalle ? ' - ' + it.detalle : '') + ' (' + it.estado + ')';
        }).join('\n');
        var total = (v.items || []).reduce(function (s, it) {
            return s + Number(it.costo || 0) * Number(it.cantidad || 1);
        }, 0);
        var msg = 'Hola ' + v.nombre + ', resumen de tu pedido:\n' + lineas + '\nTotal: Q ' + _formatNumber(total);
        if (typeof window.enviarWhatsApp === 'function') {
            window.enviarWhatsApp(tel, msg);
        } else {
            _toast('⚠️ enviarWhatsApp no disponible', 'warning');
        }
    }

    // ==================== MODAL DE VENTA ====================
    function ventaItemRowHtml(item, idx) {
        item = item || null;
        idx = (typeof idx === 'number') ? idx : 0;
        var itemId = (item && item.id) ? item.id : _generarId('itm');
        var estados = obtenerEstadosVenta();
        var estado = (item && item.estado && estados.indexOf(item.estado) >= 0) ? item.estado : estados[0];

        return ''
            + '<div class="venta-item-modal-row border border-slate-200 rounded-lg p-3 bg-slate-50" data-item-id="' + itemId + '">'
            +   '<div class="flex justify-between items-center mb-2">'
            +     '<span class="text-xs font-semibold text-slate-500">Producto #<span class="item-num">' + (idx + 1) + '</span></span>'
            +     '<button type="button" onclick="removeVentaItemRow(this)" class="text-red-400 hover:text-red-600 text-xs">🗑️ Quitar</button>'
            +   '</div>'
            +   '<div class="grid grid-cols-2 gap-2">'
            +     '<input type="text" class="item-tipo w-full border rounded p-2 text-sm" placeholder="Tipo (ej: Cargador)" value="' + _escape(item && item.tipo || '') + '" required>'
            +     '<input type="text" class="item-detalle w-full border rounded p-2 text-sm" placeholder="Detalle" value="' + _escape(item && item.detalle || '') + '">'
            +     '<input type="number" class="item-cantidad w-full border rounded p-2 text-sm" placeholder="Cantidad" step="1" min="1" value="' + (item && item.cantidad || 1) + '" required>'
            +     '<input type="number" class="item-costo w-full border rounded p-2 text-sm" placeholder="Costo unitario" step="0.01" min="0" value="' + _escape(item && item.costo !== undefined ? item.costo : '') + '" required>'
            +     '<select class="item-estado w-full border rounded p-2 text-sm col-span-2">'
            +       estados.map(function (s) {
                        return '<option ' + (estado === s ? 'selected' : '') + ' value="' + s + '">' + s + '</option>';
                    }).join('')
            +     '</select>'
            +   '</div>'
            + '</div>';
    }

    function addVentaItemRow() {
        var container = document.getElementById('ventaItemsContainer');
        if (!container) return;
        var idx = container.querySelectorAll('.venta-item-modal-row').length;
        var wrapper = document.createElement('div');
        wrapper.innerHTML = ventaItemRowHtml(null, idx);
        container.appendChild(wrapper.firstElementChild);
    }

    function removeVentaItemRow(btn) {
        var row = btn.closest('.venta-item-modal-row');
        if (row) row.remove();
    }

    function leerItemsDelModal() {
        var container = document.getElementById('ventaItemsContainer');
        if (!container) return [];
        var items = [];
        var rows = container.querySelectorAll('.venta-item-modal-row');
        rows.forEach(function (row) {
            var tipoEl = row.querySelector('.item-tipo');
            var tipo = tipoEl ? tipoEl.value.trim() : '';
            if (!tipo) return;
            var detalleEl = row.querySelector('.item-detalle');
            var cantEl = row.querySelector('.item-cantidad');
            var costoEl = row.querySelector('.item-costo');
            var estadoEl = row.querySelector('.item-estado');
            items.push({
                id: row.dataset.itemId || _generarId('itm'),
                tipo: tipo,
                detalle: detalleEl ? detalleEl.value.trim() : '',
                cantidad: cantEl ? (parseInt(cantEl.value, 10) || 1) : 1,
                costo: costoEl ? (parseFloat(costoEl.value) || 0) : 0,
                estado: estadoEl ? estadoEl.value : obtenerEstadosVenta()[0]
            });
        });
        return items;
    }

    function openVentaModal() {
        if (typeof window.showModal !== 'function') {
            console.warn('[ventas] showModal no disponible'); return;
        }
        var divisionActiva = getDivisionActiva();
        window.showModal(''
            + '<form onsubmit="saveVenta(event)" class="p-5 max-h-[90vh] overflow-y-auto">'
            +   '<h3 class="text-lg font-bold mb-4">🛒 Nueva Venta - ' + _escape(divisionActiva) + '</h3>'
            +   '<div class="space-y-3">'
            +     '<input type="text" name="nombre" placeholder="Nombre del cliente" required class="w-full border rounded p-2 text-sm">'
            +     '<input type="text" name="telefono1" placeholder="Teléfono 1" class="w-full border rounded p-2 text-sm">'
            +     '<input type="text" name="telefono2" placeholder="Teléfono 2" class="w-full border rounded p-2 text-sm">'
            +     '<input type="text" name="direccion" placeholder="Dirección" class="w-full border rounded p-2 text-sm">'
            +     '<textarea name="descripcion" placeholder="Notas (opcional)" class="w-full border rounded p-2 text-sm"></textarea>'
            +   '</div>'
            +   '<div class="mt-4">'
            +     '<div class="flex justify-between items-center mb-2">'
            +       '<label class="text-sm font-semibold text-slate-700">📦 Productos</label>'
            +       '<button type="button" onclick="addVentaItemRow()" class="text-xs bg-primary text-white px-3 py-1 rounded">+ Agregar</button>'
            +     '</div>'
            +     '<div id="ventaItemsContainer" class="space-y-3">' + ventaItemRowHtml(null, 0) + '</div>'
            +   '</div>'
            +   '<div class="mt-5 flex justify-end gap-2 sticky bottom-0 bg-white pt-3 border-t">'
            +     '<button type="button" onclick="closeModal()" class="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded">Cancelar</button>'
            +     '<button type="submit" class="px-4 py-2 text-sm bg-primary text-white rounded">Guardar</button>'
            +   '</div>'
            + '</form>'
        );
    }

    function saveVenta(e) {
        if (e && e.preventDefault) e.preventDefault();
        var state = _getState();
        var form = e && e.target ? e.target : null;
        if (!form) return;
        var data = Object.fromEntries(new FormData(form).entries());
        var items = leerItemsDelModal();
        if (items.length === 0) { _toast('⚠️ Agrega al menos un producto', 'warning'); return; }

        var unicos = [];
        items.forEach(function (i) { if (unicos.indexOf(i.estado) < 0) unicos.push(i.estado); });

        state.ventas.unshift({
            id: _generarId('v'),
            division: getDivisionActiva(),
            nombre: data.nombre,
            telefono1: data.telefono1,
            telefono2: data.telefono2,
            direccion: data.direccion,
            descripcion: data.descripcion || '',
            estado: unicos.length === 1 ? unicos[0] : items[0].estado,
            items: items,
            numeroGuia: null,
            courier: '',
            stockVinculado: [],
            createdAt: Date.now(),
            completedAt: null
        });

        _persistir();
        renderVentas();
        if (typeof window.closeModal === 'function') window.closeModal();
        _toast('✅ Venta guardada (' + items.length + ' producto(s))', 'success');
    }

    function editarVenta(id) {
        var state = _getState();
        var v = state.ventas.find(function (x) { return x.id === id; });
        if (!v) return;
        if (typeof window.showModal !== 'function') { console.warn('[ventas] showModal no disponible'); return; }

        var itemsHtml = (v.items || []).map(function (it, i) {
            return ventaItemRowHtml(it, i);
        }).join('') || ventaItemRowHtml(null, 0);

        window.showModal(''
            + '<form onsubmit="saveVentaEdit(event, \'' + id + '\')" class="p-5 max-h-[90vh] overflow-y-auto">'
            +   '<h3 class="text-lg font-bold mb-4">✏️ Editar Venta</h3>'
            +   '<div class="space-y-3">'
            +     '<input type="text" name="nombre" value="' + _escape(v.nombre) + '" required class="w-full border rounded p-2 text-sm">'
            +     '<input type="text" name="telefono1" value="' + _escape(v.telefono1 || '') + '" placeholder="Teléfono 1" class="w-full border rounded p-2 text-sm">'
            +     '<input type="text" name="telefono2" value="' + _escape(v.telefono2 || '') + '" placeholder="Teléfono 2" class="w-full border rounded p-2 text-sm">'
            +     '<input type="text" name="direccion" value="' + _escape(v.direccion || '') + '" placeholder="Dirección" class="w-full border rounded p-2 text-sm">'
            +     '<textarea name="descripcion" placeholder="Notas" class="w-full border rounded p-2 text-sm">' + _escape(v.descripcion || '') + '</textarea>'
            +   '</div>'
            +   '<div class="mt-4">'
            +     '<div class="flex justify-between items-center mb-2">'
            +       '<label class="text-sm font-semibold text-slate-700">📦 Productos</label>'
            +       '<button type="button" onclick="addVentaItemRow()" class="text-xs bg-primary text-white px-3 py-1 rounded">+ Agregar</button>'
            +     '</div>'
            +     '<div id="ventaItemsContainer" class="space-y-3">' + itemsHtml + '</div>'
            +   '</div>'
            +   '<div class="mt-5 flex justify-end gap-2 sticky bottom-0 bg-white pt-3 border-t">'
            +     '<button type="button" onclick="closeModal()" class="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded">Cancelar</button>'
            +     '<button type="submit" class="px-4 py-2 text-sm bg-primary text-white rounded">Guardar Cambios</button>'
            +   '</div>'
            + '</form>'
        );
    }

    function saveVentaEdit(e, id) {
        if (e && e.preventDefault) e.preventDefault();
        var state = _getState();
        var v = state.ventas.find(function (x) { return x.id === id; });
        if (!v) return;
        var form = e && e.target ? e.target : null;
        if (!form) return;
        var data = Object.fromEntries(new FormData(form).entries());
        var items = leerItemsDelModal();
        if (items.length === 0) { _toast('⚠️ Agrega al menos un producto', 'warning'); return; }

        var unicos = [];
        items.forEach(function (i) { if (unicos.indexOf(i.estado) < 0) unicos.push(i.estado); });

        v.nombre = data.nombre;
        v.telefono1 = data.telefono1;
        v.telefono2 = data.telefono2;
        v.direccion = data.direccion;
        v.descripcion = data.descripcion || '';
        v.items = items;
        v.estado = unicos.length === 1 ? unicos[0] : items[0].estado;

        if (ventaCompletamenteEntregada(v)) v.completedAt = v.completedAt || Date.now();
        else v.completedAt = null;

        _persistir();
        renderVentas();
        if (typeof window.closeModal === 'function') window.closeModal();
        _toast('✅ Venta actualizada', 'success');
    }

    // ==================== SELECCIÓN RÁPIDA DE CLIENTE ====================
    function openSeleccionarClienteModal() {
        var state = _getState();
        var lista = (state.clientes || []).filter(function (c) { return !c.archivado; });
        if (!lista.length) { _toast('⚠️ No hay clientes activos', 'warning'); return; }
        if (typeof window.showModal !== 'function') { console.warn('[ventas] showModal no disponible'); return; }

        window.showModal(''
            + '<div class="p-5">'
            +   '<h3 class="text-lg font-bold mb-4">👥 Seleccionar Cliente</h3>'
            +   '<div class="space-y-2 max-h-96 overflow-y-auto">'
            +     lista.map(function (c) {
                    return '<button onclick="preseleccionarCliente(\'' + c.id + '\')" class="w-full text-left p-3 bg-slate-50 hover:bg-slate-100 rounded border">'
                        +  '<p class="font-medium text-slate-800">' + _escape(c.nombre) + '</p>'
                        +  '<p class="text-xs text-slate-500">' + _escape(c.telefono1 || '') + '</p>'
                        + '</button>';
                }).join('')
            +   '</div>'
            +   '<div class="mt-4 text-right">'
            +     '<button onclick="closeModal()" class="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded">Cerrar</button>'
            +   '</div>'
            + '</div>'
        );
    }

    function preseleccionarCliente(id) {
        var state = _getState();
        var c = (state.clientes || []).find(function (x) { return x.id === id; });
        if (!c) return;

        if (typeof window.closeModal === 'function') window.closeModal();
        openVentaModal();

        setTimeout(function () {
            var form = document.querySelector('#modalContent form');
            if (!form) return;
            if (form.nombre) form.nombre.value = c.nombre || '';
            if (form.telefono1) form.telefono1.value = c.telefono1 || '';
            if (form.telefono2) form.telefono2.value = c.telefono2 || '';
            if (form.direccion) form.direccion.value = c.direccion || '';
        }, 50);
    }

    // ==================== EXPOSICIÓN GLOBAL ====================
    // Solo exponemos si NO existen ya en window (para no pisar sgi.js
    // si se carga en orden inverso). Si sgi.js ya definió sus propias
    // versiones idénticas, se mantienen las del núcleo.
    var exports = {
        seleccionarDivision: seleccionarDivision,
        renderVentas: renderVentas,
        renderVentasArchivadas: renderVentasArchivadas,
        toggleVentasArchivadas: toggleVentasArchivadas,
        restaurarVenta: restaurarVenta,
        updateVentaItemEstado: updateVentaItemEstado,
        guardarNumeroGuia: guardarNumeroGuia,
        eliminarVenta: eliminarVenta,
        eliminarVentaConfirm: eliminarVentaConfirm,
        enviarNotificacionItemVenta: enviarNotificacionItemVenta,
        enviarNotificacionResumenVenta: enviarNotificacionResumenVenta,
        ventaItemRowHtml: ventaItemRowHtml,
        addVentaItemRow: addVentaItemRow,
        removeVentaItemRow: removeVentaItemRow,
        leerItemsDelModal: leerItemsDelModal,
        openVentaModal: openVentaModal,
        saveVenta: saveVenta,
        editarVenta: editarVenta,
        saveVentaEdit: saveVentaEdit,
        openSeleccionarClienteModal: openSeleccionarClienteModal,
        preseleccionarCliente: preseleccionarCliente
    };
    Object.keys(exports).forEach(function (k) {
        if (typeof window[k] !== 'function') {
            window[k] = exports[k];
        }
    });

    // ==================== INICIALIZACIÓN DEFENSIVA ====================
    /**
     * Si al cargar ventas.js el DOM ya está listo y la pestaña de ventas
     * está visible (o sgi.js aún no ha corrido), hacemos un render inicial
     * para no dejar #ventasTableBody vacío.
     */
    function _bootstrap() {
        try {
            var tabVentas = document.getElementById('tab-ventas');
            var isVisible = tabVentas && !tabVentas.classList.contains('hidden');
            if (isVisible) renderVentas();
        } catch (e) {
            console.warn('[ventas] bootstrap warn:', e);
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', _bootstrap);
    } else {
        _bootstrap();
    }

    console.log('[ventas.js] Módulo Ventas cargado correctamente.');
})();