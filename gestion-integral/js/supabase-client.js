/* =========================================================================
   Sol Accesorios — Cliente Supabase (Offline-First)
   Archivo: gestion-integral/js/supabase-client.js
   Requiere: SDK v2 de Supabase cargado previamente desde CDN
             y js/config.js cargado previamente.

   Este módulo expone window.SGISupabase con un conjunto de métodos
   tolerantes a fallos que permiten operar el SGI en modo localStorage
   cuando Supabase no está disponible (sin conexión, SDK no cargado o
   credenciales incompletas). NUNCA lanza errores no controlados: todas
   las funciones devuelven siempre { ok, data, error }.
   ========================================================================= */

(function () {
  'use strict';

  // ------------------------------------------------------------------
  // Utilidades internas
  // ------------------------------------------------------------------

  /**
   * Devuelve true si el SDK de Supabase está cargado y las credenciales
   * de config.js son válidas (no placeholders).
   * @returns {boolean}
   */
  function detectarDisponibilidad() {
    try {
      if (typeof window.supabase === 'undefined' || !window.supabase.createClient) {
        return false;
      }
      var cfg = window.SOL_CONFIG || window.SGI_CONFIG || {};
      var url = cfg.SUPABASE_URL;
      var key = cfg.SUPABASE_ANON_KEY;
      if (!url || !key) return false;
      if (url === 'TU_SUPABASE_URL' || key === 'TU_SUPABASE_ANON_KEY') return false;
      return true;
    } catch (e) {
      return false;
    }
  }

  /**
   * Obtiene (o crea) el cliente Supabase singleton.
   * Devuelve null si no es posible inicializar.
   * @returns {object|null}
   */
  var _cliente = null;
  function obtenerCliente() {
    if (_cliente) return _cliente;

    if (!detectarDisponibilidad()) {
      return null;
    }

    try {
      var cfg = window.SOL_CONFIG || window.SGI_CONFIG;
      _cliente = window.supabase.createClient(
        cfg.SUPABASE_URL,
        cfg.SUPABASE_ANON_KEY,
        {
          auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: false
          }
        }
      );
      return _cliente;
    } catch (e) {
      console.warn('[SGISupabase] No se pudo inicializar el cliente Supabase:', e);
      return null;
    }
  }

  /**
   * Normaliza una respuesta controlada.
   * @param {boolean} ok
   * @param {*} data
   * @param {*} error
   * @returns {{ok: boolean, data: *, error: *}}
   */
  function respuesta(ok, data, error) {
    return { ok: !!ok, data: data === undefined ? null : data, error: error || null };
  }

  /**
   * Respuesta estándar cuando Supabase no está disponible.
   * @param {string} motivo
   * @returns {{ok: boolean, data: null, error: {message: string, offline: boolean}}}
   */
  function respuestaOffline(motivo) {
    return respuesta(false, null, {
      message: motivo || 'Supabase no disponible. Operando en modo offline (localStorage).',
      offline: true
    });
  }

  /**
   * Verifica que el cliente esté listo y devuelve el cliente o null.
   * @returns {object|null}
   */
  function clienteListo() {
    var c = obtenerCliente();
    if (!c) return null;
    return c;
  }

  // ------------------------------------------------------------------
  // API: USUARIOS
  // ------------------------------------------------------------------

  /**
   * Consulta todos los usuarios del SGI.
   * Tabla: public.usuarios_sgi
   * @returns {Promise<{ok: boolean, data: Array|null, error: any}>}
   */
  async function fetchUsuarios() {
    var c = clienteListo();
    if (!c) return respuestaOffline('fetchUsuarios: Supabase no disponible.');

    try {
      var res = await c.from('usuarios_sgi').select('*');
      if (res.error) {
        return respuesta(false, null, res.error);
      }
      return respuesta(true, res.data || [], null);
    } catch (err) {
      return respuesta(false, null, err);
    }
  }

  /**
   * Inserta o actualiza un usuario y sus permisos.
   * Campos esperados: id, nombre, email, rol, activo,
   *                   pestanas_permitidas, ramas_ventas,
   *                   puede_ver_contabilidad
   * @param {object} usuario
   * @returns {Promise<{ok: boolean, data: any, error: any}>}
   */
  async function upsertUsuario(usuario) {
    var c = clienteListo();
    if (!c) return respuestaOffline('upsertUsuario: Supabase no disponible.');

    if (!usuario || (!usuario.id && !usuario.email)) {
      return respuesta(false, null, { message: 'Usuario inválido: se requiere id o email.' });
    }

    try {
      // Normalizamos los campos de permisos a JSON/array según el esquema.
      var payload = {
        id: usuario.id || undefined,
        nombre: usuario.nombre || '',
        email: usuario.email || '',
        rol: usuario.rol || 'operador',
        activo: usuario.activo !== undefined ? !!usuario.activo : true,
        pestanas_permitidas: usuario.pestanas_permitidas || [],
        ramas_ventas: usuario.ramas_ventas || [],
        puede_ver_contabilidad: !!usuario.puede_ver_contabilidad,
        updated_at: new Date().toISOString()
      };

      // Si no hay id, delegamos en Supabase para generarlo.
      if (!payload.id) delete payload.id;

      var res;
      if (payload.id) {
        res = await c.from('usuarios_sgi').upsert(payload, { onConflict: 'id' }).select();
      } else {
        res = await c.from('usuarios_sgi').insert(payload).select();
      }

      if (res.error) {
        return respuesta(false, null, res.error);
      }
      return respuesta(true, (res.data && res.data[0]) || payload, null);
    } catch (err) {
      return respuesta(false, null, err);
    }
  }

  // ------------------------------------------------------------------
  // API: MÁQUINAS
  // ------------------------------------------------------------------

  /**
   * Consulta todas las máquinas registradas.
   * Tabla: public.maquinas
   * @returns {Promise<{ok: boolean, data: Array|null, error: any}>}
   */
  async function fetchMaquinas() {
    var c = clienteListo();
    if (!c) return respuestaOffline('fetchMaquinas: Supabase no disponible.');

    try {
      var res = await c.from('maquinas').select('*').order('nombre', { ascending: true });
      if (res.error) {
        return respuesta(false, null, res.error);
      }
      return respuesta(true, res.data || [], null);
    } catch (err) {
      return respuesta(false, null, err);
    }
  }

  /**
   * Inserta o actualiza una máquina.
   * Campos esperados: id, nombre, tipo, estado,
   *                   pasos, materiales, mejoras
   * @param {object} maquina
   * @returns {Promise<{ok: boolean, data: any, error: any}>}
   */
  async function upsertMaquina(maquina) {
    var c = clienteListo();
    if (!c) return respuestaOffline('upsertMaquina: Supabase no disponible.');

    if (!maquina || (!maquina.id && !maquina.nombre)) {
      return respuesta(false, null, { message: 'Máquina inválida: se requiere id o nombre.' });
    }

    try {
      var payload = {
        id: maquina.id || undefined,
        nombre: maquina.nombre || '',
        tipo: maquina.tipo || 'otro',
        estado: maquina.estado || 'libre',
        pasos: maquina.pasos || {},
        materiales: maquina.materiales || [],
        mejoras: maquina.mejoras || [],
        updated_at: new Date().toISOString()
      };

      if (!payload.id) delete payload.id;

      var res;
      if (payload.id) {
        res = await c.from('maquinas').upsert(payload, { onConflict: 'id' }).select();
      } else {
        res = await c.from('maquinas').insert(payload).select();
      }

      if (res.error) {
        return respuesta(false, null, res.error);
      }
      return respuesta(true, (res.data && res.data[0]) || payload, null);
    } catch (err) {
      return respuesta(false, null, err);
    }
  }

  /**
   * Elimina una máquina por id.
   * @param {string} id
   * @returns {Promise<{ok: boolean, data: any, error: any}>}
   */
  async function deleteMaquina(id) {
    var c = clienteListo();
    if (!c) return respuestaOffline('deleteMaquina: Supabase no disponible.');

    if (!id) {
      return respuesta(false, null, { message: 'deleteMaquina: id requerido.' });
    }

    try {
      var res = await c.from('maquinas').delete().eq('id', id);
      if (res.error) {
        return respuesta(false, null, res.error);
      }
      return respuesta(true, { id: id }, null);
    } catch (err) {
      return respuesta(false, null, err);
    }
  }

  // ------------------------------------------------------------------
  // API: ESTADO DE MÓDULOS DEL SGI
  // ------------------------------------------------------------------

  /**
   * Lee todas las filas de sgi_estado_modulos.
   * Tabla: public.sgi_estado_modulos (clave, datos, updated_at)
   * @returns {Promise<{ok: boolean, data: Array|null, error: any}>}
   */
  async function fetchEstadoModulos() {
    var c = clienteListo();
    if (!c) return respuestaOffline('fetchEstadoModulos: Supabase no disponible.');

    try {
      var res = await c.from('sgi_estado_modulos').select('*');
      if (res.error) {
        return respuesta(false, null, res.error);
      }
      return respuesta(true, res.data || [], null);
    } catch (err) {
      return respuesta(false, null, err);
    }
  }

  /**
   * Hace upsert del estado de un módulo por su clave.
   * @param {string} clave
   * @param {*} datos (JSON serializable)
   * @returns {Promise<{ok: boolean, data: any, error: any}>}
   */
  async function saveEstadoModulo(clave, datos) {
    var c = clienteListo();
    if (!c) return respuestaOffline('saveEstadoModulo: Supabase no disponible.');

    if (!clave) {
      return respuesta(false, null, { message: 'saveEstadoModulo: clave requerida.' });
    }

    try {
      var payload = {
        clave: clave,
        datos: datos === undefined ? null : datos,
        updated_at: new Date().toISOString()
      };

      var res = await c
        .from('sgi_estado_modulos')
        .upsert(payload, { onConflict: 'clave' })
        .select();

      if (res.error) {
        return respuesta(false, null, res.error);
      }
      return respuesta(true, (res.data && res.data[0]) || payload, null);
    } catch (err) {
      return respuesta(false, null, err);
    }
  }

  // ------------------------------------------------------------------
  // OBJETO GLOBAL: window.SGISupabase
  // ------------------------------------------------------------------

  var listo = detectarDisponibilidad();

  if (!listo) {
    console.warn(
      '[SGISupabase] Modo offline activo: SDK de Supabase no cargado o ' +
      'credenciales incompletas en js/config.js. El SGI operará con ' +
      'localStorage hasta que Supabase esté disponible.'
    );
  }

  window.SGISupabase = {
    // Bandera de disponibilidad consultada por sgi.js
    isReady: listo,

    // Referencia al cliente (null si no listo)
    getClient: function () {
      return obtenerCliente();
    },

    // Utilidad para forzar re-detección (p.ej. tras cargar config tarde)
    refresh: function () {
      listo = detectarDisponibilidad();
      if (!listo) {
        _cliente = null;
      }
      window.SGISupabase.isReady = listo;
      return listo;
    },

    // API de usuarios
    fetchUsuarios: fetchUsuarios,
    upsertUsuario: upsertUsuario,

    // API de máquinas
    fetchMaquinas: fetchMaquinas,
    upsertMaquina: upsertMaquina,
    deleteMaquina: deleteMaquina,

    // API de estado de módulos
    fetchEstadoModulos: fetchEstadoModulos,
    saveEstadoModulo: saveEstadoModulo
  };
})();