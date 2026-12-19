import { createRoot } from 'react-dom/client';
import { cardRoot, connectTaskCard } from '../../bridge/mcp/card.ts';
import { TaskCard } from './task-card.tsx';
import './styles.css';

const root = createRoot(cardRoot());
root.render(<TaskCard state={{ connection: 'waiting' }} />);
connectTaskCard((state) => root.render(<TaskCard state={state} />));
