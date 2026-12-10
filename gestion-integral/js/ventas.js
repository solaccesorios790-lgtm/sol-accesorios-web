/* ============================================================
   MÓDULO VENTAS - SISTEMA DE GESTIÓN INTEGRAL (SGI)
   Archivo: gestion-integral/js/ventas.js
   v2.2 - Extraído de sgi.js v5.2
          + nuevos estados de diseño/CAM
          + selector de producto desde appState.stock
          + referencia stockId / codigoProducto / stockDisponible por ítem
          + invitación al sitio web oficial al final de los mensajes
            de WhatsApp (ítem y resumen), justo antes de la firma
            "Sistema de Gestión Integral" añadida por enviarWhatsApp.
          + NUEVO v2.2:
            * Restaurado 'listo para enviar' en la lista de estados
              (junto a 'listo para la entrega' y todos los estados base
              + ESTADOS_NUEVOS, sin duplicados ni eliminaciones).
            * Al pasar un ítem a 'enviado' o 'listo para enviar' se abre
              un MODAL (window.showModal) para capturar/confirmar
              Número de Guía y Courier (con opción '+ Nuevo courier'
              inline que persiste en appState.couriers sin duplicar).
            * El estado del ítem se aplica ANTES del modal; si el usuario
              cancela, el cambio se conserva y se puede editar luego.
            * Columna Guía y Courier en renderVentas() con controles
              rápidos (🚚 Guía/Courier) y select de courier editable
              que persiste al instante, para ventas en estados
              'listo para la entrega', 'listo para enviar' o 'enviado'.

   Responsabilidades:
   - Selección de división de venta (Sol Accesorios, Sol System, etc.)
   - Tabla principal de ventas activas por división
   - Tabla de ventas entregadas/archivadas
   - Modal de creación/edición de venta (con ítems múltiples)
   - Modal de selección rápida de cliente para venta
   - Modal de Guía/Courier (al pasar a enviado / listo para enviar)
   - Notificaciones WhatsApp (ítem y resumen)
   - Estados por ítem, número de guía, restaurar, eliminar
   - Vínculo con tareas diarias (delegando en sendToDailyTasks del núcleo)
   - Selector de producto desde Stock + autorrelleno estandarizado
   - Estado automático cuando el producto de Stock tiene stock === 0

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

    // ==================== CONSTANTES ====================
    var URL_WEB_SOL = 'https://www.solaccesoriosoficial.com';
    var PIE_INVITACION_WEB = '\n\n🌐 Te invitamos a conocer todo nuestro catálogo y novedades en:\n' + URL_WEB_SOL;

    // Couriers por defecto (fallback si appState.couriers no existe)
    var COURIERS_DEFAULT = ['Cargo Expreso', 'Forza', 'Guatex'];

    // Estados que disparan modal de guía/courier
    var ESTADOS_DISPARA_GUIA = ['enviado', 'listo para enviar'];

    // Estados en los que se muestra la columna de guía/courier
    var ESTADOS_MUESTRA_GUIA = ['listo para la entrega', 'listo para enviar', 'enviado'];

    // ==================== FALLBACKS LOCALES ====================
    var _divisionFallback = 'Sol Accesorios';
    var _mostrarArchivadasFallback = false;

    // ==================== ESTADOS EXTENDIDOS (SOLO VENTAS) ====================
    /**
     * Estados base del núcleo + estados nuevos solicitados. Se conservan
     * TODOS los estados existentes para no romper datos previos.
     *
     * Los estados nuevos ('en cola para diseño', 'en diseño',
     * 'estableciendo las estrategias de corte (CAM)') se agregan a
     * ambas listas (Sol Accesorios y Fabricación/Otros) para que estén
     * disponibles en cualquier división.
     */
    var ESTADOS_NUEVOS = [
        'en cola para diseño',
        'en diseño',
        'estableciendo las estrategias de corte (CAM)'
    ];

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
            if (!Array.isArray(window.appState.stock)) window.appState.stock = [];
            if (!Array.isArray(window.appState.couriers)) window.appState.couriers = COURIERS_DEFAULT.slice();
            return window.appState;
        }
        console.warn('[ventas] appState no disponible; usando objeto temporal.');
        if (!window.appState) window.appState = {};
        if (!Array.isArray(window.appState.ventas)) window.appState.ventas = [];
        if (!Array.isArray(window.appState.stock)) window.appState.stock = [];
        if (!Array.isArray(window.appState.tareas)) window.appState.tareas = [];
        if (!Array.isArray(window.appState.couriers)) window.appState.couriers = COURIERS_DEFAULT.slice();
        return window.appState;
    }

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
        if (typeof window.seleccionarDivision === 'function' && window.seleccionarDivision !== seleccionarDivision) {
            try { window.seleccionarDivision(division); return; } catch (e) { /* ignorar */ }
        }
    }

    function getMostrarArchivadas() {
        if (typeof window.mostrarVentasArchivadas === 'boolean') return window.mostrarVentasArchivadas;
        return _mostrarArchivadasFallback;
    }
    function setMostrarArchivadas(v) {
        _mostrarArchivadasFallback = !!v;
        try { window.mostrarVentasArchivadas = !!v; } catch (e) {}
    }

    // ==================== COURIERS ====================
    /**
     * Devuelve la lista de couriers disponibles, usando appState.couriers
     * con fallback a COURIERS_DEFAULT. Siempre devuelve un array nuevo.
     */
    function obtenerCouriers() {
        var state = _getState();
        var arr = Array.isArray(state.couriers) ? state.couriers : [];
        if (!arr.length) {
            arr = COURIERS_DEFAULT.slice();
            state.couriers = arr.slice();
        }
        return arr.slice();
    }

    /**
     * Agrega un courier a appState.couriers evitando duplicados (case-insensitive).
     * Persiste el estado. Devuelve el nombre final normalizado o '' si inválido.
     */
    function agregarCourierAlEstado(nombre) {
        var limpio = String(nombre || '').trim();
        if (!limpio) return '';
        var state = _getState();
        if (!Array.isArray(state.couriers)) state.couriers = COURIERS_DEFAULT.slice();
        var existe = state.couriers.some(function (c) {
            return String(c || '').trim().toLowerCase() === limpio.toLowerCase();
        });
        if (!existe) {
            state.couriers.push(limpio);
            _persistir();
        }
        return limpio;
    }

    // ==================== DIVISIONES ====================
    function seleccionarDivision(division) {
        if (typeof window.seleccionarDivision === 'function' && window.seleccionarDivision !== seleccionarDivision) {
            window.seleccionarDivision(division);
            renderVentas();
            return;
        }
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

    /**
     * Devuelve la lista de estados para la división activa, INCLUYENDO
     * siempre 'listo para enviar' y los estados nuevos de diseño/CAM
     * (sin duplicados). No elimina ningún estado previo.
     */
    function obtenerEstadosVenta() {
        var base = getDivisionActiva() === 'Sol Accesorios'
            ? (window.ESTADOS_SOL_ACCESORIOS || [
                'en cola para fresado',
                'en preparacion para fresado',
                'en fresado',
                'en postprocesado',
                'listo para la entrega',
                'listo para enviar',
                'enviado',
                'entregado'
              ])
            : (window.ESTADOS_FABRICACION_OTROS || [
                'pendiente',
                'en diseño',
                'en fabricación',
                'listo para la entrega',
                'listo para enviar',
                'enviado',
                'entregado',
                'cancelado'
              ]);
        var out = base.slice();
        // Asegurar 'listo para enviar' sin eliminar nada
        if (out.indexOf('listo para enviar') < 0) {
            out.push('listo para enviar');
        }
        // Unir con los estados nuevos (sin duplicar)
        ESTADOS_NUEVOS.forEach(function (e) {
            if (out.indexOf(e) < 0) out.push(e);
        });
        return out;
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
            var couriers = obtenerCouriers();
            tbody.innerHTML = activas.map(function (v, index) {
                var telefonos = [];
                if (v.telefono1) telefonos.push(v.telefono1);
                if (v.telefono2) telefonos.push(v.telefono2);

                var total = (v.items || []).reduce(function (s, it) {
                    return s + Number(it.costo || 0) * Number(it.cantidad || 1);
                }, 0);

                var itemsHtml = (v.items || []).map(function (item) {
                    // Construir lista de estados que incluya el estado actual
                    // del ítem aunque no esté en la lista base (defensa).
                    var estadosItem = estados.slice();
                    if (item.estado && estadosItem.indexOf(item.estado) < 0) {
                        estadosItem.push(item.estado);
                    }
                    var codigoBadge = item.codigoProducto
                        ? '<span class="text-[10px] font-mono text-slate-500 mr-1">Cód. #' + _escape(String(item.codigoProducto)) + '</span>'
                        : '';
                    return ''
                        + '<div class="text-xs border-b border-slate-100 last:border-b-0 py-1">'
                        +   '<div class="flex justify-between gap-2">'
                        +     '<span class="font-medium text-slate-700 truncate">'
                        +       codigoBadge
                        +       _escape(item.tipo || 'Producto')
                        +       (item.detalle ? ' - ' + _escape(item.detalle) : '')
                        +       (item.cantidad > 1 ? ' (x' + item.cantidad + ')' : '')
                        +     '</span>'
                        +     '<button onclick="enviarNotificacionItemVenta(\'' + v.id + '\', \'' + item.id + '\', 1)" class="text-whatsapp text-xs">💬</button>'
                        +   '</div>'
                        +   '<select onchange="updateVentaItemEstado(\'' + v.id + '\', \'' + item.id + '\', this.value)" class="text-[10px] border rounded p-0.5 w-full mt-1">'
                        +     estadosItem.map(function (s) {
                                    return '<option ' + (item.estado === s ? 'selected' : '') + ' value="' + _escape(s) + '">' + _escape(s) + '</option>';
                              }).join('')
                        +   '</select>'
                        + '</div>';
                }).join('') || '<span class="text-xs text-slate-400">Sin ítems</span>';

                // Determinar si esta venta debe mostrar los controles de guía
                var ventaEnEstadoGuia = ESTADOS_MUESTRA_GUIA.indexOf(v.estado) >= 0;
                var algunItemEnEstadoGuia = (v.items || []).some(function (it) {
                    return it && ESTADOS_MUESTRA_GUIA.indexOf(it.estado) >= 0;
                });
                var mostrarGuia = ventaEnEstadoGuia || algunItemEnEstadoGuia;

                // Columna Guía: input + botón rápido
                var celdaGuia = mostrarGuia
                    ? ''
                        + '<input type="text" value="' + _escape(v.numeroGuia || '') + '" placeholder="No. Guía" '
                        +   'onblur="guardarNumeroGuia(\'' + v.id + '\', this.value)" '
                        +   'class="numero-guia-input w-20 text-xs border rounded px-1 py-0.5 mb-1">'
                        + '<button onclick="abrirModalGuiaCourier(\'' + v.id + '\')" '
                        +   'class="text-[10px] bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded px-1.5 py-0.5 text-slate-700 block w-full" '
                        +   'title="Editar guía y courier">🚚 Guía/Courier</button>'
                    : '<span class="text-slate-400">-</span>';

                // Columna Courier: select editable
                var celdaCourier = mostrarGuia
                    ? ''
                        + '<select onchange="actualizarCourierVenta(\'' + v.id + '\', this.value)" '
                        +   'class="text-[10px] border rounded p-0.5 w-full">'
                        +   '<option value="">— Courier —</option>'
                        +   couriers.map(function (c) {
                                var sel = (String(v.courier || '') === String(c)) ? ' selected' : '';
                                return '<option value="' + _escape(c) + '"' + sel + '>' + _escape(c) + '</option>';
                            }).join('')
                        +   '<option value="__nuevo__">+ Nuevo courier…</option>'
                        + '</select>'
                    : '<span class="text-slate-400">' + _escape(v.courier || '-') + '</span>';

                return ''
                    + '<tr class="hover:bg-slate-50 align-top">'
                    +   '<td class="px-4 py-3 text-slate-500 text-xs">#' + (activas.length - index) + '</td>'
                    +   '<td class="px-4 py-3 font-medium text-slate-800">' + _escape(v.nombre) + '</td>'
                    +   '<td class="px-4 py-3 text-xs text-slate-600">' + (telefonos.map(function (t) { return '📞 ' + _escape(t); }).join('<br>') || '-') + '</td>'
                    +   '<td class="px-4 py-3 text-slate-600 text-xs">' + _escape(v.direccion || '') + '</td>'
                    +   '<td class="px-4 py-3 max-w-xs">' + itemsHtml + '</td>'
                    +   '<td class="px-4 py-3 font-medium text-slate-700">Q ' + _formatNumber(total) + '</td>'
                    +   '<td class="px-4 py-3 text-xs">' + _escape(v.estado || '') + '</td>'
                    +   '<td class="px-4 py-3 text-xs">' + celdaGuia + '</td>'
                    +   '<td class="px-4 py-3 text-xs">' + celdaCourier + '</td>'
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

        // Si el nuevo estado dispara modal de guía/courier:
        // el estado YA quedó aplicado; si el usuario cancela, se conserva
        // y puede editarse luego desde la tabla.
        if (oldStatus !== newStatus && ESTADOS_DISPARA_GUIA.indexOf(newStatus) >= 0) {
            abrirModalGuiaCourier(ventaId, itemId);
            return;
        }

        // Notificación normal de cambio de estado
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
        var limpio = String(numeroGuia || '').trim();
        venta.numeroGuia = limpio || null;
        _persistir();
        // Re-render para reflejar cambios (y no reabrir modal)
        renderVentas();
        if (limpio) _toast('Número de guía guardado: ' + limpio, 'success');
    }

    /**
     * Actualiza el courier de una venta desde el <select> de la tabla.
     * Si el valor es '__nuevo__', se pide por prompt (compatibilidad)
     * y se agrega a appState.couriers.
     */
    function actualizarCourierVenta(id, nuevoCourier) {
        var state = _getState();
        var venta = state.ventas.find(function (v) { return v.id === id; });
        if (!venta) return;

        var valor = String(nuevoCourier || '');

        if (valor === '__nuevo__') {
            var nombre = prompt('Nombre del nuevo courier:');
            if (nombre === null) { renderVentas(); return; }
            var agregado = agregarCourierAlEstado(nombre);
            if (!agregado) { _toast('⚠️ Courier inválido', 'warning'); renderVentas(); return; }
            venta.courier = agregado;
            _persistir();
            renderVentas();
            _toast('🚚 Courier guardado: ' + agregado, 'success');
            return;
        }

        venta.courier = valor.trim();
        _persistir();
        renderVentas();
        if (venta.courier) _toast('🚚 Courier actualizado: ' + venta.courier, 'success');
    }

    function eliminarVenta(id) {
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

    // ==================== MODAL GUÍA / COURIER ====================
    /**
     * Abre el modal para capturar/confirmar Número de Guía y Courier.
     * Se usa al pasar un ítem a 'enviado' o 'listo para enviar', y también
     * desde el botón "🚚 Guía/Courier" de la tabla.
     *
     * @param {string} ventaId - ID de la venta
     * @param {string} [itemId] - ID del ítem que disparó el cambio (opcional)
     */
    function abrirModalGuiaCourier(ventaId, itemId) {
        var state = _getState();
        var venta = state.ventas.find(function (v) { return String(v.id) === String(ventaId); });
        if (!venta) { _toast('⚠️ Venta no encontrada', 'warning'); return; }

        if (typeof window.showModal !== 'function') {
            // Fallback mínimo si showModal no existe: solo toast informativo
            _toast('⚠️ showModal no disponible para capturar guía', 'warning');
            return;
        }

        var couriers = obtenerCouriers();
        var courierActual = String(venta.courier || '');
        var guiaActual = String(venta.numeroGuia || '');

        // Si el courier de la venta no está en la lista (por datos viejos),
        // lo agregamos para no perder el valor actual.
        var courierPresente = couriers.some(function (c) {
            return String(c).toLowerCase() === courierActual.toLowerCase();
        });
        if (courierActual && !courierPresente) {
            couriers.push(courierActual);
        }

        var itemRef = itemId ? String(itemId) : '';

        var optsCourier = couriers.map(function (c) {
            var sel = (String(c) === courierActual) ? ' selected' : '';
            return '<option value="' + _escape(c) + '"' + sel + '>' + _escape(c) + '</option>';
        }).join('');

        var titulo = '🚚 Datos de Envío';
        var subtitulo = venta.nombre ? ('Cliente: ' + _escape(venta.nombre)) : '';

        window.showModal(''
            + '<form onsubmit="guardarModalGuiaCourier(event, \'' + _escape(ventaId) + '\', \'' + _escape(itemRef) + '\')" class="p-5 max-h-[90vh] overflow-y-auto">'
            +   '<h3 class="text-lg font-bold mb-2">' + titulo + '</h3>'
            +   (subtitulo ? '<p class="text-xs text-slate-500 mb-3">' + subtitulo + '</p>' : '')
            +   '<div class="space-y-3">'
            +     '<div>'
            +       '<label class="block text-[11px] font-semibold text-slate-600 mb-1">Número de Guía</label>'
            +       '<input type="text" name="numeroGuia" value="' + _escape(guiaActual) + '" placeholder="Ej. 1234567890" class="w-full border rounded p-2 text-sm font-mono">'
            +     '</div>'
            +     '<div>'
            +       '<label class="block text-[11px] font-semibold text-slate-600 mb-1">Courier</label>'
            +       '<select name="courier" id="ventaCourierSelect" class="w-full border rounded p-2 text-sm" onchange="window._onCourierSelectChange(this)">'
            +         '<option value="">— Seleccionar —</option>'
            +         optsCourier
            +         '<option value="__nuevo__">+ Nuevo courier…</option>'
            +       '</select>'
            +       '<div id="ventaCourierNuevoWrap" class="mt-2 hidden">'
            +         '<label class="block text-[11px] font-semibold text-slate-600 mb-1">Nuevo courier</label>'
            +         '<input type="text" id="ventaCourierNuevoInput" placeholder="Nombre del nuevo courier" class="w-full border rounded p-2 text-sm">'
            +       '</div>'
            +     '</div>'
            +   '</div>'
            +   '<div class="mt-5 flex justify-end gap-2 sticky bottom-0 bg-white pt-3 border-t">'
            +     '<button type="button" onclick="closeModal()" class="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded">Cancelar</button>'
            +     '<button type="submit" class="px-4 py-2 text-sm bg-primary text-white rounded">Guardar</button>'
            +   '</div>'
            + '</form>'
        );
    }

    /**
     * Handler inline para el <select> de courier del modal.
     * Muestra/oculta el input de "Nuevo courier".
     */
    window._onCourierSelectChange = function (selectEl) {
        try {
            var wrap = document.getElementById('ventaCourierNuevoWrap');
            if (!wrap) return;
            if (selectEl && selectEl.value === '__nuevo__') {
                wrap.classList.remove('hidden');
                var input = document.getElementById('ventaCourierNuevoInput');
                if (input) input.focus();
            } else {
                wrap.classList.add('hidden');
            }
        } catch (e) {
            console.warn('[ventas] _onCourierSelectChange:', e);
        }
    };

    /**
     * Guarda los datos del modal de guía/courier.
     * Si el usuario eligió '+ Nuevo courier…', agrega el nuevo courier
     * a appState.couriers (sin duplicar) y lo asigna a la venta.
     * Tras guardar, ofrece notificar por WhatsApp si hay teléfono.
     */
    function guardarModalGuiaCourier(e, ventaId, itemId) {
        if (e && e.preventDefault) e.preventDefault();

        var state = _getState();
        var venta = state.ventas.find(function (v) { return String(v.id) === String(ventaId); });
        if (!venta) { _toast('⚠️ Venta no encontrada', 'warning'); return; }

        var form = e && e.target ? e.target : null;
        if (!form) return;

        var guiaEl = form.querySelector('input[name="numeroGuia"]');
        var courierEl = form.querySelector('select[name="courier"]');
        var nuevoEl = form.querySelector('#ventaCourierNuevoInput');

        var guia = guiaEl ? String(guiaEl.value || '').trim() : '';
        var courierSel = courierEl ? String(courierEl.value || '') : '';

        var courierFinal = '';

        if (courierSel === '__nuevo__') {
            var nuevoNombre = nuevoEl ? String(nuevoEl.value || '').trim() : '';
            if (!nuevoNombre) {
                _toast('⚠️ Escribe el nombre del nuevo courier o selecciona uno existente', 'warning');
                return;
            }
            courierFinal = agregarCourierAlEstado(nuevoNombre);
        } else {
            courierFinal = courierSel.trim();
        }

        venta.numeroGuia = guia || null;
        venta.courier = courierFinal || '';

        _persistir();
        if (typeof window.closeModal === 'function') window.closeModal();
        renderVentas();

        _toast('✅ Datos de envío guardados', 'success');

        // Ofrecer notificar al cliente si hay teléfono
        var tel = venta.telefono1 || venta.telefono2;
        if (tel && itemId) {
            var item = (venta.items || []).find(function (i) { return String(i.id) === String(itemId); });
            if (!item) {
                // Si no hay itemId válido, usar el primer ítem como referencia
                item = (venta.items || [])[0];
            }
            if (item) {
                var detalleGuia = venta.numeroGuia
                    ? ('\n📦 Guía: ' + venta.numeroGuia + (venta.courier ? ' (' + venta.courier + ')' : ''))
                    : '';
                var okNotif = confirm(
                    '¿Notificar por WhatsApp al cliente' + detalleGuia + '?'
                );
                if (okNotif) {
                    enviarNotificacionItemVenta(ventaId, item.id, 1);
                }
            }
        }
    }

    // ==================== NOTIFICACIONES WHATSAPP ====================
    /**
     * Notifica el cambio de estado de un ítem de venta.
     * Incluye número de guía y courier si están presentes.
     * El mensaje incluye al final un pie con la invitación al sitio
     * oficial, quedando justo antes de la firma del sistema añadida
     * por window.enviarWhatsApp.
     */
    function enviarNotificacionItemVenta(ventaId, itemId, tipo) {
        var state = _getState();
        var v = state.ventas.find(function (x) { return x.id === ventaId; });
        if (!v) return;
        var item = (v.items || []).find(function (i) { return i.id === itemId; });
        if (!item) return;
        var tel = v.telefono1 || v.telefono2;
        if (!tel) { _toast('⚠️ Cliente sin teléfono', 'warning'); return; }

        var extraEnvio = '';
        if (v.numeroGuia) {
            extraEnvio += '\n📦 Número de guía: *' + v.numeroGuia + '*';
        }
        if (v.courier) {
            extraEnvio += '\n🚚 Courier: *' + v.courier + '*';
        }

        var msg = 'Hola ' + v.nombre + ', tu pedido "' + item.tipo + '"' +
                  (item.detalle ? ' - ' + item.detalle : '') +
                  ' cambió de estado a: *' + item.estado + '*'
                  + extraEnvio
                  + PIE_INVITACION_WEB;

        if (typeof window.enviarWhatsApp === 'function') {
            window.enviarWhatsApp(tel, msg);
        } else {
            _toast('⚠️ enviarWhatsApp no disponible', 'warning');
        }
    }

    /**
     * Envía el resumen general de la venta.
     * Incluye número de guía y courier si están presentes.
     * El mensaje incluye al final un pie con la invitación al sitio
     * oficial, quedando justo antes de la firma del sistema añadida
     * por window.enviarWhatsApp.
     */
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

        var extraEnvio = '';
        if (v.numeroGuia) {
            extraEnvio += '\n\n📦 Número de guía: *' + v.numeroGuia + '*';
        }
        if (v.courier) {
            extraEnvio += '\n🚚 Courier: *' + v.courier + '*';
        }

        var msg = 'Hola ' + v.nombre + ', resumen de tu pedido:\n' + lineas + '\nTotal: Q ' + _formatNumber(total)
                  + extraEnvio
                  + PIE_INVITACION_WEB;

        if (typeof window.enviarWhatsApp === 'function') {
            window.enviarWhatsApp(tel, msg);
        } else {
            _toast('⚠️ enviarWhatsApp no disponible', 'warning');
        }
    }

    // ==================== SELECTOR DE PRODUCTOS DESDE STOCK ====================
    /**
     * Construye el HTML de opciones del <select> de productos de stock.
     * Formato de etiqueta:
     *   "Cód. #N — TIPO — VARIANTE/DETALLE (stock: X | Q costo)"
     * Si el producto no tiene código, se omite "Cód. #N — ".
     */
    function _opcionesStockHtml(selectedId) {
        var state = _getState();
        var stock = state.stock || [];
        var out = '<option value="">— Manual (llenar campos) —</option>';
        stock.forEach(function (s) {
            if (!s || typeof s !== 'object') return;
            var partes = [];
            if (s.codigo !== undefined) partes.push('Cód. #' + s.codigo);
            if (s.tipo) partes.push(s.tipo);
            var varianteDetalle = s.variante || s.detalle || '';
            if (varianteDetalle) partes.push(varianteDetalle);
            var etiqueta = partes.join(' — ');
            var extra = [];
            if (s.stock !== undefined) extra.push('stock: ' + Number(s.stock || 0));
            if (s.costo !== undefined) extra.push('Q ' + _formatNumber(s.costo || 0));
            if (extra.length) etiqueta += ' (' + extra.join(' | ') + ')';
            var selected = (selectedId && String(selectedId) === String(s.id)) ? ' selected' : '';
            out += '<option value="' + _escape(s.id) + '"' + selected + '>' + _escape(etiqueta) + '</option>';
        });
        return out;
    }

    /**
     * Deriva el estado inicial del ítem cuando el producto de stock tiene
     * stock === 0, según su estadoAccesorio.
     */
    function _estadoAutomaticoDesdeStock(stockItem) {
        if (!stockItem) return null;
        var stockDisp = Number(stockItem.stock || 0);
        if (stockDisp !== 0) return null; // Solo aplica cuando stock === 0
        var ea = String(stockItem.estadoAccesorio || '').trim();
        if (ea === 'Listo') return 'en cola para fresado';
        if (ea === 'Diseño') return 'en cola para diseño';
        if (ea === 'CAM') return 'estableciendo las estrategias de corte (CAM)';
        // Sin estadoAccesorio definido: usar el primer estado disponible de la división
        return obtenerEstadosVenta()[0];
    }

    /**
     * Deriva el "detalle" estándar combinando variante y detalle del stock.
     */
    function _detalleEstandarDesdeStock(stockItem) {
        if (!stockItem) return '';
        var variante = (stockItem.variante || '').trim();
        var detalle = (stockItem.detalle || '').trim();
        if (variante && detalle) {
            // Evitar duplicar si detalle ya incluye la variante al final
            if (detalle.indexOf(variante) >= 0) return detalle;
            return detalle + ' — ' + variante;
        }
        return detalle || variante;
    }

    /**
     * Rellena los campos de la fila al seleccionar un producto de stock.
     * Se invoca vía onchange del <select class="item-stock-select">.
     */
    function onSeleccionarProductoStock(selectEl) {
        if (!selectEl) return;
        var row = selectEl.closest('.venta-item-modal-row');
        if (!row) return;
        var stockId = selectEl.value;
        var state = _getState();

        if (!stockId) {
            // Modo manual: limpiar referencias de stock y dejar campos editables
            row.dataset.stockId = '';
            row.dataset.codigoProducto = '';
            row.dataset.stockDisponible = '';
            return;
        }

        var stockItem = (state.stock || []).find(function (s) { return String(s.id) === String(stockId); });
        if (!stockItem) return;

        var tipoEl = row.querySelector('.item-tipo');
        var detalleEl = row.querySelector('.item-detalle');
        var costoEl = row.querySelector('.item-costo');
        var estadoEl = row.querySelector('.item-estado');

        if (tipoEl) tipoEl.value = stockItem.tipo || '';
        if (detalleEl) detalleEl.value = _detalleEstandarDesdeStock(stockItem);
        if (costoEl) costoEl.value = Number(stockItem.costo || 0);

        // Estado automático si stock === 0
        var estadoAuto = _estadoAutomaticoDesdeStock(stockItem);
        if (estadoEl && estadoAuto) {
            // Asegurar que la opción exista en el select
            var existe = false;
            for (var i = 0; i < estadoEl.options.length; i++) {
                if (estadoEl.options[i].value === estadoAuto) { existe = true; break; }
            }
            if (!existe) {
                var opt = document.createElement('option');
                opt.value = estadoAuto;
                opt.textContent = estadoAuto;
                estadoEl.appendChild(opt);
            }
            estadoEl.value = estadoAuto;
        }

        // Guardar referencias en data-* de la fila
        row.dataset.stockId = stockItem.id || '';
        row.dataset.codigoProducto = (stockItem.codigo !== undefined && stockItem.codigo !== null)
            ? String(stockItem.codigo)
            : '';
        row.dataset.stockDisponible = String(Number(stockItem.stock || 0));
    }

    // ==================== MODAL DE VENTA ====================
    /**
     * Construye una fila de ítem del modal. Incluye:
     *  - Selector de producto desde Stock (opcional, "Manual" por defecto)
     *  - Campos estándar: tipo, detalle, cantidad, costo, estado
     *  - data-* con stockId, codigoProducto, stockDisponible
     */
    function ventaItemRowHtml(item, idx) {
        item = item || null;
        idx = (typeof idx === 'number') ? idx : 0;
        var itemId = (item && item.id) ? item.id : _generarId('itm');
        var estados = obtenerEstadosVenta();
        var estado = (item && item.estado && estados.indexOf(item.estado) >= 0) ? item.estado : estados[0];

        // Si el ítem guardado no tenía el estado actual en la lista base,
        // lo añadimos para que el select lo muestre seleccionado.
        var estadosOpts = estados.slice();
        if (item && item.estado && estadosOpts.indexOf(item.estado) < 0) {
            estadosOpts.push(item.estado);
        }

        var stockIdSel = (item && item.stockId) ? item.stockId : '';
        var codigoProd = (item && item.codigoProducto !== undefined && item.codigoProducto !== null)
            ? String(item.codigoProducto)
            : '';
        var stockDisp = (item && item.stockDisponible !== undefined && item.stockDisponible !== null)
            ? String(item.stockDisponible)
            : '';

        return ''
            + '<div class="venta-item-modal-row border border-slate-200 rounded-lg p-3 bg-slate-50" '
            +      'data-item-id="' + itemId + '" '
            +      'data-stock-id="' + _escape(stockIdSel) + '" '
            +      'data-codigo-producto="' + _escape(codigoProd) + '" '
            +      'data-stock-disponible="' + _escape(stockDisp) + '">'
            +   '<div class="flex justify-between items-center mb-2">'
            +     '<span class="text-xs font-semibold text-slate-500">Producto #<span class="item-num">' + (idx + 1) + '</span></span>'
            +     '<button type="button" onclick="removeVentaItemRow(this)" class="text-red-400 hover:text-red-600 text-xs">🗑️ Quitar</button>'
            +   '</div>'
            +   '<div class="mb-2">'
            +     '<label class="block text-[11px] font-semibold text-slate-500 mb-1">Seleccionar de Stock (opcional)</label>'
            +     '<select class="item-stock-select w-full border rounded p-2 text-sm" onchange="onSeleccionarProductoStock(this)">'
            +       _opcionesStockHtml(stockIdSel)
            +     '</select>'
            +   '</div>'
            +   '<div class="grid grid-cols-2 gap-2">'
            +     '<input type="text" class="item-tipo w-full border rounded p-2 text-sm" placeholder="Tipo (ej: Glock Gen 4)" value="' + _escape(item && item.tipo || '') + '" required>'
            +     '<input type="text" class="item-detalle w-full border rounded p-2 text-sm" placeholder="Detalle (ej: Standard 9mm/.40 Embudo)" value="' + _escape(item && item.detalle || '') + '">'
            +     '<input type="number" class="item-cantidad w-full border rounded p-2 text-sm" placeholder="Cantidad" step="1" min="1" value="' + (item && item.cantidad || 1) + '" required>'
            +     '<input type="number" class="item-costo w-full border rounded p-2 text-sm" placeholder="Costo unitario" step="0.01" min="0" value="' + _escape(item && item.costo !== undefined ? item.costo : '') + '" required>'
            +     '<select class="item-estado w-full border rounded p-2 text-sm col-span-2">'
            +       estadosOpts.map(function (s) {
                        return '<option ' + (estado === s ? 'selected' : '') + ' value="' + _escape(s) + '">' + _escape(s) + '</option>';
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

    /**
     * Lee todos los ítems del modal actual, preservando:
     *  - stockId, codigoProducto, stockDisponible
     *  - estado independiente por ítem
     */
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

            var stockId = row.dataset.stockId || '';
            var codigoProductoRaw = row.dataset.codigoProducto || '';
            var codigoProducto = (codigoProductoRaw !== '')
                ? parseInt(codigoProductoRaw, 10)
                : null;
            if (!isFinite(codigoProducto)) codigoProducto = null;

            var stockDisponibleRaw = row.dataset.stockDisponible || '';
            var stockDisponible = (stockDisponibleRaw !== '')
                ? Number(stockDisponibleRaw)
                : null;
            if (!isFinite(stockDisponible)) stockDisponible = null;

            items.push({
                id: row.dataset.itemId || _generarId('itm'),
                tipo: tipo,
                detalle: detalleEl ? detalleEl.value.trim() : '',
                cantidad: cantEl ? (parseInt(cantEl.value, 10) || 1) : 1,
                costo: costoEl ? (parseFloat(costoEl.value) || 0) : 0,
                estado: estadoEl ? estadoEl.value : obtenerEstadosVenta()[0],
                stockId: stockId || null,
                codigoProducto: codigoProducto,
                stockDisponible: stockDisponible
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
    var exports = {
        seleccionarDivision: seleccionarDivision,
        renderVentas: renderVentas,
        renderVentasArchivadas: renderVentasArchivadas,
        toggleVentasArchivadas: toggleVentasArchivadas,
        restaurarVenta: restaurarVenta,
        updateVentaItemEstado: updateVentaItemEstado,
        guardarNumeroGuia: guardarNumeroGuia,
        actualizarCourierVenta: actualizarCourierVenta,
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
        preseleccionarCliente: preseleccionarCliente,
        // Selector de stock
        onSeleccionarProductoStock: onSeleccionarProductoStock,
        // Guía / courier
        abrirModalGuiaCourier: abrirModalGuiaCourier,
        guardarModalGuiaCourier: guardarModalGuiaCourier,
        obtenerCouriers: obtenerCouriers,
        agregarCourierAlEstado: agregarCourierAlEstado
    };
    Object.keys(exports).forEach(function (k) {
        if (typeof window[k] !== 'function') {
            window[k] = exports[k];
        }
    });

    // ==================== INICIALIZACIÓN DEFENSIVA ====================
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

    console.log('[ventas.js] Módulo Ventas v2.2 cargado correctamente.');
})();