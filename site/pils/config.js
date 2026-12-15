/* Pilskaart backend (Supabase). `api` = "<project URL>/rest/v1", `key` = the project's public anon key
   (meant to be public: the database only lets visitors add rows, see pils/schema.sql).
   Empty api → the map shows the cafés read-only. */
window.PILS_CONFIG = {
  api: "",
  key: "",
};
