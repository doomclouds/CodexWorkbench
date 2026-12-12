import { createRoot } from 'react-dom/client';
import { createBoardRoomStream } from '../data/rooms/index.js';
import { createSuggestionService } from '../data/suggestions/index.js';
import {
  createBoardHistoryService,
  createWhiteboardEditService,
  createWhiteboardService,
} from '../data/whiteboard/index.js';
import {
  createBoardDraftStorage,
  createCommandId,
  createRoomStreamTransport,
  downloadBoardFile,
  isGuestAccessDenied,
  postArchive,
  postGuestProtobuf,
  postProtobuf,
  readArchivedDocumentAsset,
  readArchivedHtmlAsset,
  readPreferences,
  readStudioGuestEntry,
  readStudioLocation,
  rememberLayout,
  rememberPinnedOnly,
  rememberTheme,
  renderBrowserVectorExport,
  replaceStudioGuestLocation,
  resolveArchiveAssetUrl,
  subscribeStudioLocation,
  subscribeTheme,
  writeStudioLocation,
} from '../platform/browser/index.js';
import { StudioApp } from './index.js';
import { createBoardServices, createLibraryServices } from './services.js';

const container = document.getElementById('root');
if (!container) {
  throw new Error('缺少白板页面挂载点。');
}

function browserBoard(role: 'owner' | 'guest') {
  const post = role === 'guest' ? postGuestProtobuf : postProtobuf;
  const stream = createBoardRoomStream(createRoomStreamTransport(role));
  return {
    ...createBoardServices(post, stream, createCommandId),
    service: createWhiteboardService(post, resolveArchiveAssetUrl),
    editService: createWhiteboardEditService(post, resolveArchiveAssetUrl),
    historyService: createBoardHistoryService(
      post,
      resolveArchiveAssetUrl,
      renderBrowserVectorExport,
    ),
  };
}

const owner = browserBoard('owner');
const guest = {
  ...browserBoard('guest'),
  readEntry: readStudioGuestEntry,
  replaceEntry: replaceStudioGuestLocation,
  isAccessDenied: isGuestAccessDenied,
};

createRoot(container).render(
  <StudioApp
    {...owner}
    {...createLibraryServices(postProtobuf, postArchive, readArchivedHtmlAsset)}
    downloadExport={downloadBoardFile}
    localDrafts={{ actorId: 'owner', storage: createBoardDraftStorage(createCommandId) }}
    readDocumentAsset={readArchivedDocumentAsset}
    suggestions={createSuggestionService(postProtobuf, owner.editService, resolveArchiveAssetUrl)}
    guest={guest}
    createCommandId={createCommandId}
    navigation={{
      read: readStudioLocation,
      write: writeStudioLocation,
      subscribe: subscribeStudioLocation,
    }}
    preferences={{
      ...readPreferences(),
      rememberLayout,
      rememberPinnedOnly,
      rememberTheme,
      subscribeTheme,
    }}
  />,
);
