import { createRoot } from 'react-dom/client';
import { cardRoot, connectTaskCard } from '../../bridge/mcp/card.ts';
import { observeCardViewport } from './card-viewport.ts';
import { TaskCard } from './task-card.tsx';
import './styles.css';

const container = cardRoot();
observeCardViewport(container);
const root = createRoot(container);
root.render(<TaskCard state={{ connection: 'waiting' }} />);
connectTaskCard((state) => root.render(<TaskCard state={state} />));
