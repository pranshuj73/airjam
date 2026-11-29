import { createRoot } from 'react-dom/client';
import { loadPersisted } from './store';
import { App } from './ui/App';
import './styles.css';

void loadPersisted();
createRoot(document.getElementById('root')!).render(<App />);
