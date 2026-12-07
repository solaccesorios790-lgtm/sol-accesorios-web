/* ============================================================
   MÓDULO MAGWELL / FRESADOS + TACOS + OTROS ACCESORIOS
   Archivo: gestion-integral/js/magwell-fresados-tacos.js
   v2.0 - Refactor con código correlativo único + sincronización stock

   Pestaña unificada con selector superior de 3 sub-pestañas:
     - Magwell / Fresados  (por defecto al entrar por #tab-fresados)
     - Tacos               (por defecto al entrar por #tab-tacos)
     - Otros Accesorios    (nueva sub-pestaña)

   Novedades v2.0:
   - Código correlativo único persistido en appState.ultimoCodigoProducto
     (se inicializa según el mayor código existente en stock/armas/tacos/
     otrosAccesorios + 1, empezando en 1).
   - Cada ítem/variante recibe un `codigo` secuencial (1, 2, 3...) visible
     en la UI y guardado en el ítem.
   - Sincronización automática con appState.stock por `codigo`/`itemId`:
     crea/actualiza { codigo, tipo, detalle, costo, stock, variante,
     grupoKey, tarjetaId, itemId, estadoAccesorio }.
   - Al cambiar estado del ítem, se actualiza también `estadoAccesorio`
     en el registro de stock correspondiente.
   - El modal de creación de tarjeta permite añadir múltiples variantes /
     ítems iniciales en el mismo formulario (o crear uno por defecto).

   REGLAS DE COEXISTENCIA CON sgi.js:
   - NO redeclara appState, showToast, showModal, closeModal,
     saveToLocalStorage, escapeHtml, formatNumber, generarId.
   - NO toca renderAll, switchTab, renderRifas ni renderConfiguracion.
   - Lee DEFINITIONS.fresados / DEFINITIONS.tacos del núcleo si existe.
   - Al cargar, migra de forma segura appState.tacos, appState.armas y
     appState.otrosAccesorios al formato extendido
     { id, nombre, descripcion, items: [{ id, nombre, estado, codigo }] }.
   - Expone aliases de compatibilidad (openArmaModal, openTacoModal,
     openDesignModal, renderFresados, renderTacos) sin pisar los que
     ya existan en window.
   ============================================================ */

(function () {
    'use strict';

    // ==================== CONSTANTES LOCALES ====================
    var _ESTADOS_FALLBACK = ['Diseño', 'CAM', 'Listo', 'no aplica'];

    // Sub-pestaña activa: 'magwell' | 'tacos' | 'otros'
    var _subpestanaActiva = 'magwell';

    // ==================== HELPERS DEFENSIVOS ====================
    function _toast(msg, tipo) {
        if (typeof window.showToast === 'function') return window.showToast(msg, tipo);
        console.log('[magwell/toast]', tipo || 'info', msg);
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
    function _estados() {
        if (window.DEFINITIONS && Array.isArray(window.DEFINITIONS.fresados)) {
            return window.DEFINITIONS.fresados;
        }
        return _ESTADOS_FALLBACK;
    }
    function _getState() {
        if (typeof window.appState === 'object' && window.appState !== null) {
            if (!Array.isArray(window.appState.armas)) window.appState.armas = [];
            if (!Array.isArray(window.appState.tacos)) window.appState.tacos = [];
            if (!Array.isArray(window.appState.otrosAccesorios)) window.appState.otrosAccesorios = [];
            if (!Array.isArray(window.appState.designs)) window.appState.designs = [];
            if (!Array.isArray(window.appState.stock)) window.appState.stock = [];
            return window.appState;
        }
        console.warn('[magwell] appState no disponible; usando objeto temporal.');
        if (!window.appState) window.appState = {};
        if (!Array.isArray(window.appState.armas)) window.appState.armas = [];
        if (!Array.isArray(window.appState.tacos)) window.appState.tacos = [];
        if (!Array.isArray(window.appState.otrosAccesorios)) window.appState.otrosAccesorios = [];
        if (!Array.isArray(window.appState.designs)) window.appState.designs = [];
        if (!Array.isArray(window.appState.stock)) window.appState.stock = [];
        return window.appState;
    }

    // ==================== CONTADOR CORRELATIVO ÚNICO ====================
    /**
     * Calcula el mayor código existente en stock + armas + tacos +
     * otrosAccesorios y devuelve (mayor + 1), mínimo 1.
     */
    function _calcularSiguienteCodigoDesde(st) {
        var maxCodigo = 0;
        function considerar(val) {
            var n = parseInt(val, 10);
            if (isFinite(n) && n > maxCodigo) maxCodigo = n;
        }
        (st.stock || []).forEach(function (s) { if (s && s.codigo !== undefined) considerar(s.codigo); });
        ['armas', 'tacos', 'otrosAccesorios'].forEach(function (grupo) {
            (st[grupo] || []).forEach(function (t) {
                if (!t || !Array.isArray(t.items)) return;
                t.items.forEach(function (it) { if (it && it.codigo !== undefined) considerar(it.codigo); });
            });
        });
        return maxCodigo + 1;
    }

    /**
     * Asegura que st.ultimoCodigoProducto exista y sea >= siguiente calculado.
     * Devuelve el estado actualizado.
     */
    function _asegurarContador(st) {
        var minimo = _calcularSiguienteCodigoDesde(st);
        var actual = parseInt(st.ultimoCodigoProducto, 10);
        if (!isFinite(actual) || actual < minimo) {
            st.ultimoCodigoProducto = minimo;
        }
        return st;
    }

    /**
     * Reserva y devuelve el siguiente código correlativo único.
     */
    function _siguienteCodigo(st) {
        _asegurarContador(st);
        var codigo = parseInt(st.ultimoCodigoProducto, 10) || 1;
        st.ultimoCodigoProducto = codigo + 1;
        return codigo;
    }

    // ==================== SINCRONIZACIÓN CON STOCK ====================
    /**
     * Busca (o crea) el registro de stock enlazado a un ítem.
     * Clave de enlace: itemId (preferente) o (grupoKey+tarjetaId+codigo).
     * Devuelve el registro de stock (nunca null si se crea).
     */
    function _upsertStockItem(st, grupoKey, tarjeta, item) {
        if (!st || !tarjeta || !item) return null;
        if (!Array.isArray(st.stock)) st.stock = [];

        var encontrado = null;
        if (item.id) {
            encontrado = st.stock.find(function (s) { return s && String(s.itemId) === String(item.id); });
        }
        if (!encontrado && item.codigo !== undefined) {
            encontrado = st.stock.find(function (s) {
                return s && s.codigo !== undefined && String(s.codigo) === String(item.codigo);
            });
        }
        if (!encontrado && item.id) {
            encontrado = st.stock.find(function (s) {
                return s && String(s.tarjetaId) === String(tarjeta.id)
                    && (s.variante === item.nombre || s.itemId === item.id);
            });
        }

        var detalleBase = (tarjeta.descripcion || '').trim();
        var variante = (item.nombre || '').trim();
        var detalle = detalleBase
            ? (variante ? detalleBase + ' — ' + variante : detalleBase)
            : (variante || '');

        if (encontrado) {
            // Actualiza solo metadatos y estado; respeta costo/stock existentes
            encontrado.codigo = item.codigo !== undefined ? item.codigo : encontrado.codigo;
            encontrado.tipo = tarjeta.nombre || encontrado.tipo || '';
            encontrado.detalle = detalle || encontrado.detalle || '';
            encontrado.variante = variante || encontrado.variante || '';
            encontrado.grupoKey = grupoKey;
            encontrado.tarjetaId = tarjeta.id;
            encontrado.itemId = item.id;
            encontrado.estadoAccesorio = item.estado;
            encontrado.updatedAt = Date.now();
            if (encontrado.costo === undefined) encontrado.costo = 0;
            if (encontrado.stock === undefined) encontrado.stock = 0;
            return encontrado;
        }

        var nuevo = {
            id: _generarId('stock'),
            codigo: item.codigo !== undefined ? item.codigo : _siguienteCodigo(st),
            tipo: tarjeta.nombre || '',
            detalle: detalle,
            variante: variante,
            grupoKey: grupoKey,
            tarjetaId: tarjeta.id,
            itemId: item.id,
            estadoAccesorio: item.estado,
            costo: 0,
            stock: 0,
            createdAt: Date.now()
        };
        // Garantiza que el código del ítem coincida con el de stock
        if (item.codigo === undefined) item.codigo = nuevo.codigo;
        st.stock.push(nuevo);
        return nuevo;
    }

    /**
     * Al cambiar el estado de un ítem, propaga el cambio a stock.
     */
    function _actualizarEstadoEnStock(st, item) {
        if (!st || !item) return;
        if (!Array.isArray(st.stock)) return;
        var ref = null;
        if (item.id) {
            ref = st.stock.find(function (s) { return s && String(s.itemId) === String(item.id); });
        }
        if (!ref && item.codigo !== undefined) {
            ref = st.stock.find(function (s) {
                return s && s.codigo !== undefined && String(s.codigo) === String(item.codigo);
            });
        }
        if (ref) {
            ref.estadoAccesorio = item.estado;
            ref.updatedAt = Date.now();
        }
    }

    /**
     * Elimina de stock los registros enlazados a un ítem de tarjeta.
     */
    function _eliminarStockItem(st, grupoKey, tarjeta, item) {
        if (!st || !Array.isArray(st.stock)) return;
        st.stock = st.stock.filter(function (s) {
            if (!s) return false;
            var coincideItem = item && s.itemId && String(s.itemId) === String(item.id);
            var coincideCodigo = item && item.codigo !== undefined
                && s.codigo !== undefined && String(s.codigo) === String(item.codigo);
            var coincideTarjeta = tarjeta && s.tarjetaId && String(s.tarjetaId) === String(tarjeta.id)
                && s.variante === (item && item.nombre);
            return !(coincideItem || coincideCodigo || coincideTarjeta);
        });
    }

    /**
     * Elimina de stock todos los registros enlazados a una tarjeta completa.
     */
    function _eliminarStockTarjeta(st, tarjeta) {
        if (!st || !Array.isArray(st.stock) || !tarjeta) return;
        st.stock = st.stock.filter(function (s) {
            return !(s && s.tarjetaId && String(s.tarjetaId) === String(tarjeta.id));
        });
    }

    // ==================== MIGRACIÓN SEGURA ====================
    /**
     * Migra un array de tarjetas al formato extendido:
     *   { id, nombre, descripcion, items: [ { id, nombre, estado, codigo } ] }
     */
    function _migrarTarjetas(arr, st, grupoKey) {
        if (!Array.isArray(arr)) return [];
        return arr.map(function (t) {
            if (!t || typeof t !== 'object') return null;
            var copia = Object.assign({}, t);
            if (!Array.isArray(copia.items)) {
                copia.items = [{
                    id: _generarId('itm'),
                    nombre: copia.nombre || 'Ítem',
                    estado: _estados()[0] || 'Diseño'
                }];
            } else {
                copia.items = copia.items.map(function (it) {
                    if (!it || typeof it !== 'object') return null;
                    var estado = it.estado;
                    if (_estados().indexOf(estado) < 0) estado = _estados()[0] || 'Diseño';
                    return {
                        id: it.id || _generarId('itm'),
                        nombre: it.nombre || 'Ítem',
                        estado: estado,
                        codigo: it.codigo // puede ser undefined; se asigna abajo si falta
                    };
                }).filter(Boolean);
            }
            if (!copia.id) copia.id = _generarId('card');
            if (!copia.nombre) copia.nombre = 'Sin nombre';
            if (typeof copia.descripcion !== 'string') copia.descripcion = '';

            // Asignar código correlativo y sincronizar stock
            copia.items.forEach(function (it) {
                if (it.codigo === undefined) {
                    it.codigo = _siguienteCodigo(st);
                }
                _upsertStockItem(st, grupoKey, copia, it);
            });

            return copia;
        }).filter(Boolean);
    }

    function _migrarTodo() {
        var st = _getState();
        _asegurarContador(st);
        st.armas = _migrarTarjetas(st.armas, st, 'armas');
        st.tacos = _migrarTarjetas(st.tacos, st, 'tacos');
        st.otrosAccesorios = _migrarTarjetas(st.otrosAccesorios, st, 'otrosAccesorios');
        _asegurarContador(st);
    }

    // ==================== HELPERS DE UI ====================
    function _badgeClase(estado) {
        switch (estado) {
            case 'Diseño':    return 'diseno';
            case 'CAM':       return 'cam';
            case 'Listo':     return 'listo';
            case 'no aplica': return 'noaplica';
            default:          return 'cam';
        }
    }

    function _tarjetaHtml(tarjeta, grupoKey) {
        if (!tarjeta || typeof tarjeta !== 'object') return '';
        var estados = _estados();
        var itemsHtml = (tarjeta.items || []).map(function (it) {
            var badge = '';
            estados.forEach(function (e) {
                badge += '<button type="button" '
                    + 'onclick="cambiarEstadoItem(\'' + grupoKey + '\',\'' + _escape(tarjeta.id) + '\',\'' + _escape(it.id) + '\',\'' + _escape(e) + '\')" '
                    + 'class="estado-badge ' + _badgeClase(e) + ' ' + (it.estado === e ? '' : 'opacity-50') + '" '
                    + 'title="Cambiar a ' + _escape(e) + '">' + _escape(e) + '</button>';
            });
            var acciones = ''
                + '<button type="button" onclick="openDesignItemModal(\'' + _escape(tarjeta.id) + '\',\'' + _escape(it.id) + '\')" class="text-xs bg-slate-200 px-2 py-1 rounded" title="Editar ítem">✏️</button>';
            var codigoTxt = (it.codigo !== undefined)
                ? '<span class="text-[10px] font-mono text-slate-500 mr-1">#' + _escape(String(it.codigo)) + '</span>'
                : '';
            return ''
                + '<div class="producto-item" style="align-items:flex-start;">'
                +   '<div class="flex-1 min-w-0">'
                +     '<div class="font-medium text-slate-700">' + codigoTxt + _escape(it.nombre || '') + '</div>'
                +     '<div class="flex flex-wrap gap-1 mt-1">' + badge + '</div>'
                +   '</div>'
                +   '<div class="flex-shrink-0 ml-2">' + acciones + '</div>'
                + '</div>';
        }).join('');

        return ''
            + '<div class="maquina-card mb-3" data-grupo="' + grupoKey + '" data-id="' + _escape(tarjeta.id) + '">'
            +   '<div class="maquina-header" onclick="toggleTarjeta(\'' + grupoKey + '\',\'' + _escape(tarjeta.id) + '\')">'
            +     '<div class="flex items-center gap-3">'
            +       '<span class="text-lg">' + (grupoKey === 'armas' ? '🔫' : grupoKey === 'tacos' ? '⚔️' : '🧩') + '</span>'
            +       '<div>'
            +         '<p class="font-semibold text-slate-800">' + _escape(tarjeta.nombre || 'Sin nombre') + '</p>'
            +         '<p class="text-xs text-slate-500">' + _escape(tarjeta.descripcion || '') + '</p>'
            +       '</div>'
            +     '</div>'
            +     '<div class="proveedor-acciones">'
            +       '<button onclick="event.stopPropagation();openTarjetaModal(\'' + grupoKey + '\',\'' + _escape(tarjeta.id) + '\')" title="Editar">✏️</button>'
            +       '<button class="danger" onclick="event.stopPropagation();eliminarTarjeta(\'' + grupoKey + '\',\'' + _escape(tarjeta.id) + '\')" title="Eliminar">🗑️</button>'
            +     '</div>'
            +   '</div>'
            +   '<div class="maquina-body">'
            +     '<div class="proveedor-seccion">'
            +       '<h4>Ítems <button type="button" onclick="openAddItemModal(\'' + grupoKey + '\',\'' + _escape(tarjeta.id) + '\')" class="text-xs bg-primary text-white px-2 py-0.5 rounded">+ Añadir</button></h4>'
            +       (itemsHtml || '<p class="text-xs text-slate-400">Sin ítems</p>')
            +     '</div>'
            +   '</div>'
            + '</div>';
    }

    function _renderGrupo(grupoKey, contenedorId) {
        var st = _getState();
        var cont = document.getElementById(contenedorId);
        if (!cont) return;
        var lista = st[grupoKey] || [];
        cont.innerHTML = lista.length
            ? lista.map(function (t) { return _tarjetaHtml(t, grupoKey); }).join('')
            : '<div class="proveedor-empty">Sin registros. Usa "Añadir" para crear el primero.</div>';
    }

    // ==================== SELECTOR SUPERIOR DE SUB-PESTAÑAS ====================
    function _selectorHtml() {
        var tabs = [
            { id: 'magwell', icon: '🔫', label: 'Magwell' },
            { id: 'tacos',   icon: '⚔️', label: 'Tacos' },
            { id: 'otros',   icon: '🧩', label: 'Otros Accesorios' }
        ];
        return ''
            + '<div class="flex gap-2 mb-4 flex-wrap" id="subTabsMagwell">'
            +   tabs.map(function (t) {
                    var activo = _subpestanaActiva === t.id;
                    return '<button type="button" '
                        + 'onclick="cambiarSubpestanaFresados(\'' + t.id + '\')" '
                        + 'class="division-btn ' + (activo ? 'active' : '') + '">'
                        +   t.icon + ' ' + t.label
                        + '</button>';
                }).join('')
            + '</div>';
    }

    function _renderContenidoPorSubpestana(contenedorId) {
        if (_subpestanaActiva === 'magwell') {
            _renderGrupo('armas', contenedorId);
        } else if (_subpestanaActiva === 'tacos') {
            _renderGrupo('tacos', contenedorId);
        } else {
            _renderGrupo('otrosAccesorios', contenedorId);
        }
    }

    function _renderUnificadoEn(contenedorId) {
        var cont = document.getElementById(contenedorId);
        if (!cont) return;
        cont.innerHTML = ''
            + _selectorHtml()
            + '<div id="' + contenedorId + '-items"></div>';
        _renderContenidoPorSubpestana(contenedorId + '-items');
    }

    function cambiarSubpestanaFresados(sub) {
        if (['magwell', 'tacos', 'otros'].indexOf(sub) < 0) return;
        _subpestanaActiva = sub;
        var selectores = document.querySelectorAll('#subTabsMagwell button');
        selectores.forEach(function (btn) {
            var etiqueta = btn.textContent || '';
            var esActivo = (sub === 'magwell' && etiqueta.indexOf('Magwell') >= 0)
                || (sub === 'tacos'   && etiqueta.indexOf('Tacos') >= 0)
                || (sub === 'otros'   && etiqueta.indexOf('Otros') >= 0);
            btn.classList.toggle('active', esActivo);
        });
        _renderContenidoPorSubpestana('armasListContainer-items');
        _renderContenidoPorSubpestana('tacosContainer-items');
    }

    // ==================== RENDERS EXPUESTOS ====================
    function renderFresados() {
        if (!_subpestanaActiva || _subpestanaActiva === 'tacos') {
            _subpestanaActiva = 'magwell';
        }
        _renderUnificadoEn('armasListContainer');
    }

    function renderTacos() {
        _subpestanaActiva = 'tacos';
        _renderUnificadoEn('tacosContainer');
    }

    function renderOtrosAccesorios() {
        _subpestanaActiva = 'otros';
        if (document.getElementById('tacosContainer')) {
            _renderUnificadoEn('tacosContainer');
        } else if (document.getElementById('armasListContainer')) {
            _renderUnificadoEn('armasListContainer');
        }
    }

    // ==================== ACCIONES SOBRE TARJETAS E ÍTEMS ====================
    function toggleTarjeta(grupoKey, cardId) {
        var card = document.querySelector('.maquina-card[data-grupo="' + grupoKey + '"][data-id="' + cardId + '"]');
        if (card) card.classList.toggle('expanded');
    }

    function cambiarEstadoItem(grupoKey, cardId, itemId, estado) {
        var estados = _estados();
        if (estados.indexOf(estado) < 0) { _toast('⚠️ Estado no válido', 'warning'); return; }
        var st = _getState();
        var lista = st[grupoKey] || [];
        var tarjeta = lista.find(function (t) { return String(t.id) === String(cardId); });
        if (!tarjeta) return;
        var item = (tarjeta.items || []).find(function (i) { return String(i.id) === String(itemId); });
        if (!item) return;
        item.estado = estado;
        tarjeta.updatedAt = Date.now();

        // Propagar a stock
        _actualizarEstadoEnStock(st, item);

        _persistir();
        _refrescarVistaActiva();
        if (typeof window.renderStock === 'function') {
            try { window.renderStock(); } catch (e) { console.warn('[magwell] renderStock:', e); }
        }
    }

    function _refrescarVistaActiva() {
        if (document.getElementById('armasListContainer-items')) {
            _renderContenidoPorSubpestana('armasListContainer-items');
        }
        if (document.getElementById('tacosContainer-items')) {
            _renderContenidoPorSubpestana('tacosContainer-items');
        }
    }

    // ==================== MODAL TARJETA (arma / taco / otro) ====================
    /**
     * Crea o edita una TARJETA. En modo creación, permite agregar una o
     * más VARIANTES / ÍTEMS iniciales en el mismo modal (cada una con su
     * estado inicial). Si no se añade ninguna, se crea un ítem por defecto
     * con el nombre de la tarjeta.
     */
    function openTarjetaModal(grupoKey, cardId) {
        var st = _getState();
        var lista = st[grupoKey] || [];
        var tarjeta = cardId
            ? lista.find(function (t) { return String(t.id) === String(cardId); })
            : null;

        var tituloGrupo = grupoKey === 'armas' ? 'Arma / Magwell'
            : grupoKey === 'tacos' ? 'Accesorio Táctico'
            : 'Otro Accesorio';

        var estados = _estados();
        var opcionesEstado = estados.map(function (e) {
            return '<option value="' + _escape(e) + '">' + _escape(e) + '</option>';
        }).join('');

        // En edición no permitimos tocar variantes desde aquí (se gestionan con
        // los botones + Añadir / ✏️ de cada ítem). En creación, mostramos el
        // bloque de variantes iniciales.
        var variantesHtml = cardId ? '' : ''
            + '<div class="mt-4">'
            +   '<p class="text-sm font-semibold text-slate-700 mb-2">Variantes / Ítems iniciales</p>'
            +   '<div id="variantesInicialesList" class="space-y-2"></div>'
            +   '<button type="button" onclick="agregarVarianteInicial()" class="mt-2 text-xs bg-slate-200 px-3 py-1 rounded">+ Añadir variante</button>'
            +   '<p class="text-[11px] text-slate-500 mt-1">Si no añades ninguna, se creará un ítem con el nombre de la tarjeta.</p>'
            + '</div>';

        _showModal(''
            + '<form onsubmit="guardarTarjeta(event,\'' + grupoKey + '\',\'' + (cardId || '') + '\')" class="p-5 max-h-[90vh] overflow-y-auto">'
            +   '<h3 class="text-lg font-bold mb-4">' + (cardId ? '✏️ Editar' : '➕ Nuevo') + ' ' + tituloGrupo + '</h3>'
            +   '<div class="space-y-3">'
            +     '<input type="text" name="nombre" required placeholder="Nombre (ej. Glock Gen 4)" value="' + _escape(tarjeta && tarjeta.nombre || '') + '" class="w-full border rounded p-2 text-sm">'
            +     '<input type="text" name="descripcion" placeholder="Descripción (ej. Standard 9mm/.40 Embudo)" value="' + _escape(tarjeta && tarjeta.descripcion || '') + '" class="w-full border rounded p-2 text-sm">'
            +   '</div>'
            +   variantesHtml
            +   '<div class="mt-5 flex justify-end gap-2">'
            +     '<button type="button" onclick="closeModal()" class="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded">Cancelar</button>'
            +     '<button type="submit" class="px-4 py-2 text-sm bg-primary text-white rounded">Guardar</button>'
            +   '</div>'
            + '</form>'
        );

        // Si es creación, inicializamos el listado de variantes en el DOM del modal
        if (!cardId) {
            // Añadimos una variante vacía por defecto (el usuario puede quitarla)
            _renderVariantesIniciales([]);
        }
    }

    /**
     * Renderiza el listado dinámico de variantes iniciales dentro del modal
     * de creación de tarjeta.
     */
    function _renderVariantesIniciales(variantes) {
        var cont = document.getElementById('variantesInicialesList');
        if (!cont) return;
        var estados = _estados();
        var opcionesEstado = estados.map(function (e) {
            return '<option value="' + _escape(e) + '">' + _escape(e) + '</option>';
        }).join('');

        if (!variantes.length) {
            cont.innerHTML = '<p class="text-xs text-slate-400 italic">Sin variantes añadidas todavía.</p>';
            return;
        }

        cont.innerHTML = variantes.map(function (v, idx) {
            return ''
                + '<div class="flex gap-2 items-center" data-variante-idx="' + idx + '">'
                +   '<input type="text" data-rol="nombre" placeholder="Variante (ej. ReloadMaster)" value="' + _escape(v.nombre || '') + '" class="flex-1 border rounded p-2 text-sm">'
                +   '<select data-rol="estado" class="border rounded p-2 text-sm">'
                +     estados.map(function (e) {
                        return '<option value="' + _escape(e) + '"' + (v.estado === e ? ' selected' : '') + '>' + _escape(e) + '</option>';
                    }).join('')
                +   '</select>'
                +   '<button type="button" onclick="quitarVarianteInicial(' + idx + ')" class="text-xs bg-red-100 text-red-600 px-2 py-1 rounded">🗑️</button>'
                + '</div>';
        }).join('');
    }

    // Buffer en memoria del modal de creación (variantes iniciales)
    var _variantesInicialesBuffer = [];

    function agregarVarianteInicial() {
        _variantesInicialesBuffer.push({ nombre: '', estado: _estados()[0] || 'Diseño' });
        _renderVariantesIniciales(_variantesInicialesBuffer);
    }

    function quitarVarianteInicial(idx) {
        if (idx < 0 || idx >= _variantesInicialesBuffer.length) return;
        _variantesInicialesBuffer.splice(idx, 1);
        _renderVariantesIniciales(_variantesInicialesBuffer);
    }

    /**
     * Recolecta el estado actual de las variantes visibles en el modal.
     */
    function _leerVariantesInicialesDelDOM() {
        var cont = document.getElementById('variantesInicialesList');
        if (!cont) return [];
        var filas = cont.querySelectorAll('[data-variante-idx]');
        var out = [];
        filas.forEach(function (fila) {
            var nombreInput = fila.querySelector('input[data-rol="nombre"]');
            var estadoSelect = fila.querySelector('select[data-rol="estado"]');
            var nombre = nombreInput ? nombreInput.value.trim() : '';
            var estado = estadoSelect ? estadoSelect.value : (_estados()[0] || 'Diseño');
            if (nombre) {
                out.push({ nombre: nombre, estado: estado });
            }
        });
        return out;
    }

    // ==================== GUARDAR TARJETA ====================
    function guardarTarjeta(e, grupoKey, cardId) {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        var st = _getState();
        if (!Array.isArray(st[grupoKey])) st[grupoKey] = [];
        var form = e && e.target ? e.target : null;
        if (!form) return;
        var data = Object.fromEntries(new FormData(form).entries());
        var nombre = (data.nombre || '').trim();
        var descripcion = (data.descripcion || '').trim();
        if (!nombre) { _toast('⚠️ El nombre es obligatorio', 'warning'); return; }

        _asegurarContador(st);

        if (cardId) {
            // -------- EDICIÓN --------
            var tarjeta = st[grupoKey].find(function (t) { return String(t.id) === String(cardId); });
            if (tarjeta) {
                tarjeta.nombre = nombre;
                tarjeta.descripcion = descripcion;
                tarjeta.updatedAt = Date.now();
                // Re-sincronizar metadatos en stock (nombre/descripcion pueden cambiar)
                (tarjeta.items || []).forEach(function (it) {
                    _upsertStockItem(st, grupoKey, tarjeta, it);
                });
            }
        } else {
            // -------- CREACIÓN --------
            var variantes = _leerVariantesInicialesDelDOM();
            if (!variantes.length) {
                variantes = [{ nombre: nombre, estado: _estados()[0] || 'Diseño' }];
            }
            var nuevaTarjeta = {
                id: _generarId('card'),
                nombre: nombre,
                descripcion: descripcion,
                items: variantes.map(function (v) {
                    return {
                        id: _generarId('itm'),
                        nombre: v.nombre,
                        estado: v.estado,
                        codigo: _siguienteCodigo(st)
                    };
                }),
                createdAt: Date.now()
            };
            st[grupoKey].push(nuevaTarjeta);
            // Sincronizar stock para cada variante
            nuevaTarjeta.items.forEach(function (it) {
                _upsertStockItem(st, grupoKey, nuevaTarjeta, it);
            });
            // Reset del buffer de variantes iniciales
            _variantesInicialesBuffer = [];
        }

        _asegurarContador(st);
        _persistir();
        _refrescarVistaActiva();
        if (typeof window.renderStock === 'function') {
            try { window.renderStock(); } catch (err) { console.warn('[magwell] renderStock:', err); }
        }
        _closeModal();
        _toast('✅ Guardado', 'success');
    }

    function eliminarTarjeta(grupoKey, cardId) {
        if (!confirm('¿Eliminar este registro? También se eliminarán sus ítems y sus registros de stock vinculados.')) return;
        var st = _getState();
        var tarjeta = (st[grupoKey] || []).find(function (t) { return String(t.id) === String(cardId); });
        if (tarjeta) {
            _eliminarStockTarjeta(st, tarjeta);
        }
        st[grupoKey] = (st[grupoKey] || []).filter(function (t) {
            return String(t.id) !== String(cardId);
        });
        _persistir();
        _refrescarVistaActiva();
        if (typeof window.renderStock === 'function') {
            try { window.renderStock(); } catch (e) { console.warn('[magwell] renderStock:', e); }
        }
        _toast('Registro eliminado', 'success');
    }

    // ==================== MODAL AÑADIR / EDITAR ÍTEM ====================
    function openAddItemModal(grupoKey, cardId) {
        var st = _getState();
        var tarjeta = (st[grupoKey] || []).find(function (t) { return String(t.id) === String(cardId); });
        if (!tarjeta) return;
        var estados = _estados();

        _showModal(''
            + '<form onsubmit="guardarItemTarjeta(event,\'' + grupoKey + '\',\'' + _escape(cardId) + '\',\'\')" class="p-5">'
            +   '<h3 class="text-lg font-bold mb-4">➕ Añadir ítem</h3>'
            +   '<div class="space-y-3">'
            +     '<input type="text" name="nombre" required placeholder="Nombre del ítem" class="w-full border rounded p-2 text-sm">'
            +     '<select name="estado" class="w-full border rounded p-2 text-sm">'
            +       estados.map(function (e) { return '<option value="' + _escape(e) + '">' + _escape(e) + '</option>'; }).join('')
            +     '</select>'
            +   '</div>'
            +   '<div class="mt-5 flex justify-end gap-2">'
            +     '<button type="button" onclick="closeModal()" class="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded">Cancelar</button>'
            +     '<button type="submit" class="px-4 py-2 text-sm bg-primary text-white rounded">Guardar</button>'
            +   '</div>'
            + '</form>'
        );
    }

    function openDesignItemModal(cardId, itemId) {
        var st = _getState();
        var tarjeta = (st.armas || []).find(function (t) { return String(t.id) === String(cardId); })
            || (st.tacos || []).find(function (t) { return String(t.id) === String(cardId); })
            || (st.otrosAccesorios || []).find(function (t) { return String(t.id) === String(cardId); });
        if (!tarjeta) return;
        var item = (tarjeta.items || []).find(function (i) { return String(i.id) === String(itemId); });
        if (!item) return;
        var estados = _estados();

        var grupoKey = 'armas';
        if ((st.tacos || []).some(function (t) { return String(t.id) === String(cardId); })) grupoKey = 'tacos';
        else if ((st.otrosAccesorios || []).some(function (t) { return String(t.id) === String(cardId); })) grupoKey = 'otrosAccesorios';

        _showModal(''
            + '<form onsubmit="guardarItemTarjeta(event,\'' + grupoKey + '\',\'' + _escape(cardId) + '\',\'' + _escape(itemId) + '\')" class="p-5">'
            +   '<h3 class="text-lg font-bold mb-4">✏️ Editar ítem</h3>'
            +   '<div class="space-y-3">'
            +     '<input type="text" name="nombre" required placeholder="Nombre del ítem" value="' + _escape(item.nombre || '') + '" class="w-full border rounded p-2 text-sm">'
            +     '<select name="estado" class="w-full border rounded p-2 text-sm">'
            +       estados.map(function (e) { return '<option ' + (item.estado === e ? 'selected' : '') + ' value="' + _escape(e) + '">' + _escape(e) + '</option>'; }).join('')
            +     '</select>'
            +     (item.codigo !== undefined
                    ? '<p class="text-xs text-slate-500">Código: <span class="font-mono">#' + _escape(String(item.codigo)) + '</span></p>'
                    : '')
            +   '</div>'
            +   '<div class="mt-5 flex justify-end gap-2">'
            +     '<button type="button" onclick="closeModal()" class="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded">Cancelar</button>'
            +     '<button type="submit" class="px-4 py-2 text-sm bg-primary text-white rounded">Guardar</button>'
            +   '</div>'
            + '</form>'
        );
    }

    function guardarItemTarjeta(e, grupoKey, cardId, itemId) {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        var st = _getState();
        var tarjeta = (st[grupoKey] || []).find(function (t) { return String(t.id) === String(cardId); });
        if (!tarjeta) return;
        var form = e && e.target ? e.target : null;
        if (!form) return;
        var data = Object.fromEntries(new FormData(form).entries());
        var nombre = (data.nombre || '').trim();
        var estado = data.estado;
        if (!nombre) { _toast('⚠️ El nombre es obligatorio', 'warning'); return; }
        if (_estados().indexOf(estado) < 0) estado = _estados()[0];

        _asegurarContador(st);

        if (itemId) {
            var item = (tarjeta.items || []).find(function (i) { return String(i.id) === String(itemId); });
            if (item) {
                item.nombre = nombre;
                item.estado = estado;
                if (item.codigo === undefined) item.codigo = _siguienteCodigo(st);
                _upsertStockItem(st, grupoKey, tarjeta, item);
            }
        } else {
            if (!Array.isArray(tarjeta.items)) tarjeta.items = [];
            var nuevoItem = {
                id: _generarId('itm'),
                nombre: nombre,
                estado: estado,
                codigo: _siguienteCodigo(st)
            };
            tarjeta.items.push(nuevoItem);
            _upsertStockItem(st, grupoKey, tarjeta, nuevoItem);
        }
        tarjeta.updatedAt = Date.now();
        _asegurarContador(st);
        _persistir();
        _refrescarVistaActiva();
        if (typeof window.renderStock === 'function') {
            try { window.renderStock(); } catch (err) { console.warn('[magwell] renderStock:', err); }
        }
        _closeModal();
        _toast('✅ Ítem guardado', 'success');
    }

    // ==================== ALIASES DE COMPATIBILIDAD ====================
    var exports = {
        renderFresados: renderFresados,
        renderTacos: renderTacos,
        renderOtrosAccesorios: renderOtrosAccesorios,
        cambiarSubpestanaFresados: cambiarSubpestanaFresados,
        subpestanaFresadosActiva: function () { return _subpestanaActiva; },
        toggleTarjeta: toggleTarjeta,
        openTarjetaModal: openTarjetaModal,
        guardarTarjeta: guardarTarjeta,
        eliminarTarjeta: eliminarTarjeta,
        openAddItemModal: openAddItemModal,
        openDesignItemModal: openDesignItemModal,
        guardarItemTarjeta: guardarItemTarjeta,
        cambiarEstadoItem: cambiarEstadoItem,
        // Variantes iniciales en el modal de creación
        agregarVarianteInicial: agregarVarianteInicial,
        quitarVarianteInicial: quitarVarianteInicial,
        // Aliases legacy
        openArmaModal: function (id) { return openTarjetaModal('armas', id); },
        openTacoModal: function (id) { return openTarjetaModal('tacos', id); },
        openOtroAccesorioModal: function (id) { return openTarjetaModal('otrosAccesorios', id); },
        openDesignModal: function () { /* delegado al núcleo si existe */ },
        saveDesign: function () { /* delegado al núcleo si existe */ }
    };
    Object.keys(exports).forEach(function (k) {
        if (typeof window[k] !== 'function') {
            window[k] = exports[k];
        }
    });

    // ==================== INICIALIZACIÓN DEFENSIVA ====================
    function _bootstrap() {
        try {
            _migrarTodo();
            var tabFres = document.getElementById('tab-fresados');
            var tabTacos = document.getElementById('tab-tacos');
            var fresVisible = tabFres && !tabFres.classList.contains('hidden');
            var tacosVisible = tabTacos && !tabTacos.classList.contains('hidden');
            if (fresVisible) {
                _subpestanaActiva = 'magwell';
                _renderUnificadoEn('armasListContainer');
            }
            if (tacosVisible) {
                _subpestanaActiva = 'tacos';
                _renderUnificadoEn('tacosContainer');
            }
        } catch (e) {
            console.warn('[magwell] bootstrap warn:', e);
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', _bootstrap);
    } else {
        _bootstrap();
    }

    console.log('[magwell-fresados-tacos.js] Módulo v2.0 cargado. Sub-pestaña activa:', _subpestanaActiva);
})();