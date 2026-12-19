import { createRoot } from 'react-dom/client';
import { adminRoot, connectAdmin } from '../../bridge/mcp/admin.ts';
import { AdminApp } from './admin-app.tsx';
import { AdminController } from './controller.ts';
import { StatusText } from '../ui/index.ts';

const root = createRoot(adminRoot());
let controller: AdminController | undefined;
root.render(
  <div className="admin-empty" role="status">
    正在连接团队管理…
  </div>,
);

async function start() {
  const client = await connectAdmin(() => void controller?.refresh());
  controller = new AdminController(client);
  root.render(<AdminApp controller={controller} />);
  await controller.refresh();
}

start().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  root.render(
    <div className="admin-empty" role="alert">
      <StatusText tone="danger">{message}</StatusText>
    </div>,
  );
});
