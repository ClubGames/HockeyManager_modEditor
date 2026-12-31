import { api } from '../api';
import type { Backend } from './types';

/** Storage backend that talks to the Express API (`server/index.js`). */
export const remoteBackend: Backend = {
  mode: 'remote',
  listProjects: api.listProjects,
  examples: api.examples,
  importProject: api.importProject,
  importExample: api.importExample,
  getProject: api.getProject,
  getFiles: api.getFiles,
  saveDocs: api.saveDocs,
  rename: api.rename,
  remove: api.remove,
  duplicate: api.duplicate,
  reset: api.reset,
  getFile: api.getFile,
  putFile: api.putFile,
  deleteFile: api.deleteFile,
  upload: api.upload,
  assetUrl: api.assetUrl,
  downloadExport: async (id: string) => {
    const anchor = document.createElement('a');
    anchor.href = api.exportUrl(id);
    anchor.download = '';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  },
  downloadFile: async (id: string, path: string) => {
    const anchor = document.createElement('a');
    anchor.href = api.assetUrl(id, path);
    anchor.download = path.split('/').pop() || 'file';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  },
};
