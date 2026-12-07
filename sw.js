---
layout: null
---
{%- comment -%}
  The service worker, for using the app offline. It has to be at the root of
  the site, so a site using this theme with remote_theme needs a copy of this
  file. It is only used with serviceWorker: true in _data/config.yml.
{%- endcomment -%}
{% include service-worker.js %}
