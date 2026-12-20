import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentProps,
} from 'react';
import type { ArchiveImportService } from '../data/archive-import/index.js';
import type { BoardCatalogService, CatalogManagementService } from '../data/catalog/index.js';
import { createDocumentSourceReader } from './document-source-reader.js';
import { createCatalogBoardRename, createCatalogDirectory } from '../data/catalog/index.js';
import {
  documentTemplateBlocks,
  maxDocumentImageBytes,
  type DocumentService,
} from '../data/documents/index.js';
import type { HtmlPageService } from '../data/html-pages/index.js';
import type { WorkbookService } from '../data/workbooks/index.js';
import type { RequestWorkDownload } from '../data/work-download/index.js';
import type { BoardRoomSession } from '../data/rooms/index.js';
import type { BoardSharingService } from '../data/sharing/index.js';
import type { StudioLocation } from '../platform/navigation/index.js';
import './app.css';
import {
  createCatalogThumbnailRenderer,
  createHtmlThumbnailRenderer,
} from './catalog-thumbnails.js';
import { createWorkbenchBoardLinkCopy } from './copy-workbench-board-link.js';
import { editorModules, studioPages } from './routes.js';
import { AppShell } from './shell/index.js';
import { WhiteboardApp, type CreateRoomSession } from './WhiteboardApp.js';
import { useArchiveImport } from './workflows/archive-import/useArchiveImport.js';
import { useBoardCreation } from './workflows/board-creation/useBoardCreation.js';

type WorkbenchProps = ComponentProps<typeof WorkbenchPage>;
type StudioLayout = WorkbenchProps['preferences']['layout'];
type StudioTheme = WorkbenchProps['preferences']['resolvedTheme'];
type FolderNavigation = WorkbenchProps['folderNavigation'];
type QueryState = WorkbenchProps['queryState'];
type BoardPageProps = ComponentProps<typeof WhiteboardPage>;
type GuestShell = NonNullable<ComponentProps<typeof AppShell>['guest']>;
type RenderGuestBoard = GuestShell['renderBoard'];
type BoardAccess = Parameters<RenderGuestBoard>[1];

type BoardServices = Pick<
  ComponentProps<typeof WhiteboardApp>,
  | 'service'
  | 'exportBoard'
  | 'editService'
  | 'historyService'
  | 'feedbackService'
  | 'sharingService'
  | 'createRoomSession'
>;

interface GuestPorts extends BoardServices {
  readonly sharingService: BoardSharingService;
  readonly readEntry: () => GuestShell['entry'] | undefined;
  readonly replaceEntry: (boardId?: string) => void;
  readonly isAccessDenied: GuestShell['isAccessDenied'];
}

const readNoProject = () => undefined;

interface StudioNavigation {
  readonly readCurrentProjectId?: () => string | undefined;
  readonly read: () => StudioLocation;
  readonly readBoardView?: () => BoardPageProps['initialBoardView'];
  readonly write: (location: StudioLocation) => void;
  readonly subscribe: (listener: () => void) => () => void;
}

interface StudioPreferences {
  readonly layout: StudioLayout;
  readonly resolvedTheme: StudioTheme;
  readonly pinnedOnly?: boolean;
  readonly rememberLayout: (layout: StudioLayout) => void;
  readonly rememberPinnedOnly?: (pinnedOnly: boolean) => void;
  readonly rememberTheme: (theme: StudioTheme) => void;
  readonly subscribeTheme?: (listener: (theme: StudioTheme) => void) => () => void;
}

type ReadImage = NonNullable<ComponentProps<typeof DocumentPage>['readImage']>;

type AttachContext = (id: string, title: string, text: string) => Promise<void>;

export interface StudioAppProps extends BoardServices {
  readonly catalog: BoardCatalogService;
  readonly catalogManagement?: CatalogManagementService;
  readonly htmlPages?: HtmlPageService;
  readonly workbooks?: WorkbookService;
  readonly documents?: DocumentService;
  readonly readDocumentRasterImage?: (file: File, maximumBytes: number) => ReturnType<ReadImage>;
  readonly attachDocumentContext?: AttachContext;
  readonly attachHtmlDraft?: AttachContext;
  readonly attachWorkbookContext?: AttachContext;
  readonly navigation: StudioNavigation;
  readonly preferences: StudioPreferences;
  readonly createCommandId: () => string;
  readonly onViewContext?: BoardPageProps['onViewContext'];
  readonly releaseBoardAssets?: () => void;
  readonly archiveImport?: ArchiveImportService;
  readonly downloadExport?: RequestWorkDownload;
  readonly downloadObjectFile?: BoardPageProps['downloadObjectFile'];
  readonly prepareSvgPreview?: BoardPageProps['prepareSvgPreview'];
  readonly clipboard?: BoardPageProps['clipboard'];
  readonly localDrafts?: BoardPageProps['localDrafts'];
  readonly readDocumentAsset?: BoardPageProps['readDocumentAsset'];
  readonly readDocumentImageFile?: BoardPageProps['readDocumentImageFile'];
  readonly suggestions?: BoardPageProps['suggestions'];
  readonly onAttachReviewSource?: BoardPageProps['onAttachReviewSource'];
  readonly prepareImage?: BoardPageProps['prepareImage'];
  readonly prepareVideo?: BoardPageProps['prepareVideo'];
  readonly copyShareLink?: (url: string) => Promise<void>;
  readonly guest?: GuestPorts;
}

const {
  whiteboard: WhiteboardPage,
  workbench: WorkbenchPage,
  'html-page': HtmlPage,
  workbook: WorkbookPage,
  document: DocumentPage,
  'recycle-bin': RecycleBinPage,
} = studioPages;

const newHtmlPageTitle = '未命名 HTML 页面';
const newHtmlPageSource = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${newHtmlPageTitle}</title>
  <style>
    :root { color-scheme: light dark; }
    body { margin: 2rem; font: 1rem/1.6 system-ui, sans-serif; }
  </style>
</head>
<body>
  <main><p>在 Codex 对话里描述你想要的页面，Agent 会更新这里。</p></main>
</body>
</html>`;

interface GuestWhiteboardProps extends BoardPageProps {
  readonly boardId: string;
  readonly access: BoardAccess;
  readonly createRoomSession?: CreateRoomSession;
  readonly onConnected: () => void;
}

function GuestWhiteboard({
  access,
  boardId,
  createRoomSession,
  onConnected,
  ...props
}: GuestWhiteboardProps) {
  const room = useMemo(() => createRoomSession?.(boardId), [boardId, createRoomSession]);
  const [draftIdentity, setDraftIdentity] = useState<{
    readonly room: BoardRoomSession;
    readonly actorId: string;
  }>();
  const checkAccess = useEffectEvent(onConnected);
  useEffect(() => {
    if (!room) {
      return;
    }

    const session = room;
    let wasOnline = false;
    let knownActor: string | undefined;
    function observeConnection() {
      const state = session.getSnapshot();
      const online = state.status === 'online';
      const connected = online && !wasOnline;
      wasOnline = online;
      if (online || state.status === 'accessLost') {
        const actor = online ? state.actorId : undefined;
        if (knownActor !== actor) {
          knownActor = actor;
          setDraftIdentity(actor ? { room: session, actorId: 'guest:' + actor } : undefined);
        }
      }
      if (connected) {
        checkAccess();
      }
    }

    const unsubscribe = room.subscribe(observeConnection);
    observeConnection();
    return unsubscribe;
  }, [room]);

  const draftActor = draftIdentity?.room === room ? draftIdentity?.actorId : undefined;
  const localDrafts =
    props.localDrafts && draftActor ? { ...props.localDrafts, actorId: draftActor } : undefined;
  const readyToEdit = !props.localDrafts || !room || draftActor !== undefined;

  return (
    <WhiteboardPage
      {...props}
      boardId={boardId}
      room={room}
      editAccess={access.canEdit && readyToEdit}
      commentAccess={access.canComment}
      localDrafts={localDrafts}
    />
  );
}

export function StudioApp(props: StudioAppProps) {
  const {
    catalog,
    catalogManagement,
    htmlPages,
    workbooks,
    documents,
    attachDocumentContext,
    readDocumentRasterImage,
    attachHtmlDraft,
    attachWorkbookContext,
    navigation,
    releaseBoardAssets,
    preferences,
    createCommandId,
    archiveImport,
    downloadExport,
    historyService,
    sharingService,
    copyShareLink,
    guest,
  } = props;
  const currentProject = useSyncExternalStore(
    navigation.subscribe,
    navigation.readCurrentProjectId ?? readNoProject,
  );
  const [route, setRoute] = useState(() => ({
    location: navigation.read(),
    guestEntry: guest?.readEntry(),
  }));
  const { location, guestEntry } = route;
  const activeBoardId = location.kind === 'whiteboard' ? location.boardId : undefined;
  useEffect(
    () => (activeBoardId ? releaseBoardAssets : undefined),
    [activeBoardId, releaseBoardAssets],
  );
  const [layout, setLayout] = useState(preferences.layout);
  const [resolvedTheme, setTheme] = useState(preferences.resolvedTheme);
  const [searchExpanded, setSearchExpanded] = useState(false);
  const [folderView, setFolderView] = useState<{ host?: string; selection: FolderNavigation }>();
  const [workbenchQuery, setWorkbenchQuery] = useState<{ host?: string; value: QueryState }>();
  const folderNavigation = folderView?.host === currentProject ? folderView?.selection : undefined;
  const subscribeTheme = preferences.subscribeTheme;
  const initialPinnedOnly = catalog.folders ? false : preferences.pinnedOnly;
  const includeHtmlPages = Boolean(htmlPages);
  const includeWorkbooks = Boolean(workbooks);
  const includeDocuments = Boolean(documents);
  const readDocumentSource = useMemo(
    () => createDocumentSourceReader({ workbooks, htmlPages, historyService }),
    [workbooks, htmlPages, historyService],
  );
  const directory = useMemo(
    () =>
      createCatalogDirectory(
        catalog,
        initialPinnedOnly,
        includeHtmlPages,
        includeWorkbooks,
        includeDocuments,
      ),
    [catalog, initialPinnedOnly, includeHtmlPages, includeWorkbooks, includeDocuments],
  );
  const watchHtmlPageChanges = useCallback(
    (onChange: () => void, signal: AbortSignal) => catalog.watchChanges?.('', onChange, signal),
    [catalog],
  );
  const routeGeneration = useRef(0);
  const shareEntry = useRef<string>(undefined);
  const renameBoard = useMemo(
    () =>
      catalogManagement && createCatalogBoardRename(catalog, catalogManagement, createCommandId),
    [catalog, catalogManagement, createCommandId],
  );
  const copyBoardLink = useMemo(
    () =>
      sharingService && copyShareLink
        ? createWorkbenchBoardLinkCopy(sharingService, copyShareLink, createCommandId)
        : undefined,
    [sharingService, copyShareLink, createCommandId],
  );
  const renderThumbnail = useMemo(
    () => catalog.getBoardThumbnail && createCatalogThumbnailRenderer(catalog.getBoardThumbnail),
    [catalog],
  );
  const renderHtmlThumbnail = useMemo(
    () =>
      htmlPages?.getThumbnail &&
      createHtmlThumbnailRenderer(htmlPages.getThumbnail.bind(htmlPages)),
    [htmlPages],
  );
  const openCreatedBoard = {
    createCommandId,
    readRouteGeneration: () => routeGeneration.current,
    onOpenBoard: handleOpenBoard,
  };
  const importFlow = useArchiveImport({ ...openCreatedBoard, service: archiveImport });
  const [creationNotice, setCreationNotice] = useState<ComponentProps<typeof AppShell>['notice']>();
  const shellNotice = useMemo(() => {
    const feedback = importFlow.feedback;
    if (location.kind !== 'workbench' && feedback?.kind === 'success' && feedback.actions) {
      return { ...feedback, actions: undefined };
    }

    return feedback ?? creationNotice;
  }, [creationNotice, importFlow.feedback, location.kind]);
  const dismissCreationNotice = useCallback(() => setCreationNotice(undefined), []);
  const creation = useBoardCreation({
    ...openCreatedBoard,
    service: catalog,
    onLateConfirmation(action) {
      directory.reload();
      if (action === 'create') {
        setCreationNotice({ kind: 'success', message: '作品已创建，可从 Luming Studio II 打开。' });
      }
    },
  });

  const handleHistoryNavigation = useEffectEvent(() => {
    changeRoute(navigation.read());
  });

  useEffect(() => navigation.subscribe(() => handleHistoryNavigation()), [navigation]);

  useEffect(() => subscribeTheme?.(setTheme), [subscribeTheme]);

  function changeRoute(location: StudioLocation, openSharingBoard?: string) {
    shareEntry.current = openSharingBoard;
    routeGeneration.current += 1;
    setRoute({ location, guestEntry: guest?.readEntry() });
  }

  function navigate(target: StudioLocation, openSharingBoard?: string) {
    navigation.write(target);
    changeRoute(target, openSharingBoard);
  }

  function navigateGuest(boardId?: string) {
    guest?.replaceEntry(boardId);
    routeGeneration.current += 1;
    setRoute({ location: navigation.read(), guestEntry: guest?.readEntry() });
  }

  function handleOpenBoard(boardId: string) {
    navigate({ kind: 'whiteboard', boardId });
  }

  const createDocument: WorkbenchProps['createDocument'] =
    documents &&
    (async (commandId, folderId, title, template, signal) => {
      const blocks = documentTemplateBlocks(template);
      const { documentId } = await documents.create({ commandId, title, folderId, blocks }, signal);
      return documentId;
    });
  const createWorkbook: WorkbenchProps['createWorkbook'] =
    workbooks &&
    (async (commandId, folderId, title, signal) => {
      const { workbookId } = await workbooks.create({ commandId, title, folderId }, signal);
      return workbookId;
    });
  const createHtmlPage: WorkbenchProps['createHtmlPage'] =
    htmlPages &&
    (async (commandId, folderId, signal) => {
      const { entry } = await htmlPages.create(
        { commandId, title: newHtmlPageTitle, source: newHtmlPageSource, starter: true, folderId },
        signal,
      );

      return entry.pageId;
    });

  const prepareHtmlDraft: NonNullable<ComponentProps<typeof HtmlPage>['onDraft']> = async (
    page,
    viewport,
  ) => {
    const pageId = page.entry.pageId;
    const current = navigation.read();
    if (current.kind !== 'html-page' || current.pageId !== pageId) {
      throw new Error('请从当前 HTML 页面发起修改。');
    }

    const revision = String(page.revision);
    const title = 'HTML 原型 · ' + page.entry.title;
    const text = [
      '鹿鸣 HTML 原型',
      JSON.stringify({
        pageId,
        title: page.entry.title,
        revision,
        viewport,
        read: { action: 'source', pageId, revision },
      }),
      '请用 html_page_read 读取这个版本的源码，按用户要求生成页面。',
    ].join('\n');

    if (attachHtmlDraft) {
      await attachHtmlDraft(pageId, title, text);
    } else if (copyShareLink) {
      await copyShareLink(text);
    }
  };

  const prepareHtmlContext: ComponentProps<typeof HtmlPage>['onAttachContext'] =
    attachHtmlDraft &&
    ((page, selection) => {
      const pageId = page.entry.pageId;
      const title = page.entry.title;
      const revision = String(page.revision);
      const text = [
        '鹿鸣 HTML 页面选区',
        JSON.stringify({
          pageId,
          title,
          revision,
          ...selection,
          read: { action: 'source', pageId, revision },
        }),
        'targets 为选中元素的现场摘录。需要源码时用 html_page_read 读取对应保存版本。',
      ].join('\n');

      return attachHtmlDraft(pageId, 'HTML 选区 · ' + title, text);
    });

  const prepareWorkbookContext: ComponentProps<typeof WorkbookPage>['onAttachContext'] =
    attachWorkbookContext &&
    ((draft) => {
      const { workbookId, sheetId, sheetName, addresses } = draft;
      const revision = String(draft.revision);
      const content = [
        '鹿鸣工作簿选区',
        JSON.stringify({
          workbookId,
          title: draft.workbookTitle,
          sheetId,
          sheetName,
          revision,
          addresses,
          preview: draft.preview,
          previewTruncated: draft.previewTruncated,
          text: draft.text,
          read: { action: 'range', workbookId, sheetId, revision, address: addresses[0] },
        }),
        '如需精读，按 addresses 逐段调用 workbook_read。修改前核对最新保存版本和目标单元格。',
      ].join('\n');

      return attachWorkbookContext(workbookId, '工作簿选区 · ' + sheetName, content);
    });

  const prepareDocumentContext: ComponentProps<typeof DocumentPage>['onAttachContext'] =
    attachDocumentContext &&
    ((draft) => {
      const { documentId, documentTitle, excerpt, selection, text } = draft;
      const revision = String(draft.revision);
      const read = {
        documentId,
        revision,
        ...('range' in selection ? selection.range : selection),
      };
      const content = [
        '鹿鸣文档选区',
        JSON.stringify({ title: documentTitle, excerpt, text, read }),
        '请用 artifact_context 和 read 参数读取选区的 Markdown，再按用户的说明处理。',
      ].join('\n');

      return attachDocumentContext(documentId, '文档选区 · ' + documentTitle, content);
    });

  function handleOpenBoardSharing(boardId: string) {
    navigate({ kind: 'whiteboard', boardId }, boardId);
  }

  function consumeShareEntry(boardId: string) {
    if (shareEntry.current !== boardId) {
      return false;
    }

    shareEntry.current = undefined;
    return true;
  }

  function handleReturnFromBoard() {
    navigate({ kind: 'workbench' });
  }

  function handleReturnFromRecycleBin() {
    setWorkbenchQuery(undefined);
    directory.setPinnedOnly(false, true);
    navigate({ kind: 'workbench' });
  }

  function changeLayout(next: StudioLayout) {
    preferences.rememberLayout(next);
    setLayout(next);
  }

  function changeTheme(next: StudioTheme) {
    preferences.rememberTheme(next);
    setTheme(next);
  }

  const theme = { resolvedTheme, onThemeChange: changeTheme };
  const searchExpansion = { expanded: searchExpanded, onExpandedChange: setSearchExpanded };

  function boardView(source: BoardServices, canEdit: boolean) {
    return {
      service: source.service,
      createRoomSession: source.createRoomSession,
      historyService: source.historyService,
      feedbackService: source.feedbackService,
      sharingService: source.sharingService,
      exportBoard: source.exportBoard,
      editService: canEdit ? source.editService : undefined,
      readDocumentImageFile: canEdit ? props.readDocumentImageFile : undefined,
      prepareImage: canEdit ? props.prepareImage : undefined,
      prepareVideo: canEdit ? props.prepareVideo : undefined,
      createCommandId,
      fitOnMount: true,
      initialBoardView: navigation.readBoardView?.(),
      onViewContext: props.onViewContext,
      downloadExport,
      downloadObjectFile: props.downloadObjectFile,
      clipboard: props.clipboard,
      localDrafts: props.localDrafts,
      readDocumentAsset: props.readDocumentAsset,
      prepareSvgPreview: props.prepareSvgPreview,
      copyShareLink,
    };
  }

  function renderPage() {
    if (location.kind === 'whiteboard') {
      return (
        <WhiteboardApp
          boardId={location.boardId}
          {...boardView(props, true)}
          onBack={handleReturnFromBoard}
          suggestions={props.suggestions}
          onAttachReviewSource={props.onAttachReviewSource}
          renameBoard={renameBoard}
          consumeShareEntry={() => consumeShareEntry(location.boardId)}
        />
      );
    }

    const work = { createCommandId, onBack: handleReturnFromBoard, download: downloadExport };
    if (location.kind === 'document' && documents) {
      return (
        <DocumentPage
          key={location.documentId}
          documentId={location.documentId}
          service={documents}
          theme={theme.resolvedTheme}
          {...work}
          onAttachContext={prepareDocumentContext}
          readSource={readDocumentSource}
          readImage={
            readDocumentRasterImage &&
            ((file) => readDocumentRasterImage(file, maxDocumentImageBytes))
          }
        />
      );
    }
    if (location.kind === 'workbook' && workbooks) {
      return (
        <WorkbookPage
          key={location.workbookId}
          workbookId={location.workbookId}
          service={workbooks}
          {...work}
          onAttachContext={prepareWorkbookContext}
        />
      );
    }
    if (location.kind === 'html-page') {
      return (
        <HtmlPage
          key={location.pageId}
          pageId={location.pageId}
          service={htmlPages}
          watchChanges={watchHtmlPageChanges}
          {...work}
          draftMode={attachHtmlDraft ? 'attach' : 'copy'}
          onDraft={attachHtmlDraft || copyShareLink ? prepareHtmlDraft : undefined}
          onAttachContext={prepareHtmlContext}
        />
      );
    }

    const pagePreferences = {
      ...theme,
      layout,
      onLayoutChange: changeLayout,
    };

    const library = {
      management: catalogManagement,
      htmlPages,
      workbooks,
      documents,
      renderThumbnail,
      createCommandId,
      searchExpansion,
    };

    if (location.kind === 'recycle-bin') {
      return (
        <RecycleBinPage
          {...library}
          folderLifecycle={catalog.folderLifecycle}
          onBack={handleReturnFromRecycleBin}
          preferences={pagePreferences}
          initialQuery={directory.getSnapshot().query}
          onQueryChange={directory.setQuery}
        />
      );
    }

    return (
      <WorkbenchPage
        {...library}
        currentProjectId={currentProject}
        catalog={catalog}
        directory={directory}
        onOpenBoard={handleOpenBoard}
        editorModules={editorModules}
        renderHtmlThumbnail={renderHtmlThumbnail}
        onOpenHtmlPage={htmlPages && ((pageId) => navigate({ kind: 'html-page', pageId }))}
        onOpenWorkbook={workbooks && ((workbookId) => navigate({ kind: 'workbook', workbookId }))}
        onOpenDocument={documents && ((documentId) => navigate({ kind: 'document', documentId }))}
        createHtmlPage={createHtmlPage}
        createDocument={createDocument}
        createWorkbook={createWorkbook}
        copyBoardLink={copyBoardLink}
        onOpenSharing={handleOpenBoardSharing}
        creation={creation}
        onOpenTrash={catalogManagement ? () => navigate({ kind: 'recycle-bin' }) : undefined}
        archiveImport={importFlow.workbench}
        preferences={{ ...pagePreferences, onPinnedOnlyChange: preferences.rememberPinnedOnly }}
        folderNavigation={folderNavigation}
        queryState={workbenchQuery?.host === currentProject ? workbenchQuery?.value : undefined}
        onQueryStateChange={(changes) =>
          setWorkbenchQuery((current) => ({
            host: currentProject,
            value: {
              ...(current?.host === currentProject ? current?.value : undefined),
              ...changes,
            },
          }))
        }
        onFolderNavigationChange={(selection) => setFolderView({ host: currentProject, selection })}
      />
    );
  }

  const renderGuestBoard: RenderGuestBoard = (boardId, access, { onAccessLost, onConnected }) => {
    if (!guest) {
      return null;
    }

    return (
      <GuestWhiteboard
        key={boardId}
        {...boardView(guest, access.canEdit)}
        access={access}
        boardId={boardId}
        onRoomAccessLost={onAccessLost}
        onConnected={onConnected}
        lanSharing={access.scope === 'lan'}
      />
    );
  };

  const guestShell =
    guest && guestEntry
      ? {
          entry: guestEntry,
          service: guest.sharingService,
          isAccessDenied: guest.isAccessDenied,
          onJoin: navigateGuest,
          onExit: () => navigateGuest(),
          renderBoard: renderGuestBoard,
        }
      : undefined;

  return (
    <AppShell
      resolvedTheme={resolvedTheme}
      notice={shellNotice}
      onDismissNotice={importFlow.feedback ? importFlow.dismissFeedback : dismissCreationNotice}
      onPageInteraction={location.kind === 'workbench' ? importFlow.noteInteraction : undefined}
      guest={guestShell}
    >
      {!guestEntry && renderPage()}
    </AppShell>
  );
}
