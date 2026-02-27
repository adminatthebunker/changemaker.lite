/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
  readonly VITE_MEDIA_API_URL?: string;
  readonly VITE_MKDOCS_URL?: string;
  readonly VITE_DOMAIN?: string;
  readonly VITE_MKDOCS_SITE_PORT?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare module 'grapesjs-tabs' {
  import { Plugin } from 'grapesjs';
  const plugin: Plugin;
  export default plugin;
}

declare module 'grapesjs-touch' {
  import { Plugin } from 'grapesjs';
  const plugin: Plugin;
  export default plugin;
}
