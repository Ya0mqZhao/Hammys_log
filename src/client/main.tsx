import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AdminApp } from './Admin';
import { PublicApp } from './PublicApp';
import './styles.css';

const isAdmin = window.location.pathname === '/admin' || window.location.pathname.startsWith('/admin/');

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>{isAdmin ? <AdminApp /> : <PublicApp />}</StrictMode>,
);
