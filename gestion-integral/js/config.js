/* =========================================================================
   Sol Accesorios — Configuración de Supabase
   Archivo: gestion-integral/js/config.js
   Requiere: SDK v2 de Supabase cargado previamente desde CDN
   ========================================================================= */

(function () {
  'use strict';

  // ------------------------------------------------------------------
  // Configuración pública del proyecto.
  // Reemplaza los valores de marcador por los reales de tu proyecto.
  // ------------------------------------------------------------------
  window.SOL_CONFIG = {
    SUPABASE_URL: 'https://uoaflvhdlhfedoaszqbg.supabase.co',
    SUPABASE_ANON_KEY: 'sb_publishable_K9YTnlJQrq_9IydySW74hw_ao0kjbRY',
  };

  // ------------------------------------------------------------------
  // Singleton del cliente Supabase.
  // Se crea una sola vez y se reutiliza en todas las llamadas.
  // ------------------------------------------------------------------
  var _clienteSupabase = null;

  /**
   * Devuelve una instancia única del cliente Supabase.
   * Lanza un error claro si el SDK no está disponible o la
   * configuración no ha sido completada.
   *
   * @returns {object} Cliente Supabase (singleton)
   */
  function getSupabaseClient() {
    if (_clienteSupabase) {
      return _clienteSupabase;
    }

    // Verificar que el SDK v2 esté cargado desde el CDN.
    if (typeof window.supabase === 'undefined' || !window.supabase.createClient) {
      throw new Error(
        'SDK de Supabase no disponible. Verifica la carga de ' +
        'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2'
      );
    }

    var cfg = window.SOL_CONFIG || {};
    var url = cfg.SUPABASE_URL;
    var key = cfg.SUPABASE_ANON_KEY;

    if (!url || !key || url === 'TU_SUPABASE_URL' || key === 'TU_SUPABASE_ANON_KEY') {
      throw new Error(
        'Configuración de Supabase incompleta. Edita js/config.js con ' +
        'SUPABASE_URL y SUPABASE_ANON_KEY reales.'
      );
    }

    _clienteSupabase = window.supabase.createClient(url, key, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false
      }
    });

    return _clienteSupabase;
  }

  // Exposición global del helper.
  window.getSupabaseClient = getSupabaseClient;
})();