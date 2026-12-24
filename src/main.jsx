import { StrictMode } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import '@fontsource-variable/archivo/wdth.css';
import './styles/app.css';
import { routes } from './routes';

const root = document.getElementById('root');
const app = (
  <StrictMode>
    <RouterProvider router={createBrowserRouter(routes)} />
  </StrictMode>
);

// In the finished site the page is there already, made by scripts/pages.js. React then only brings it to life.
if (root.firstElementChild) hydrateRoot(root, app);
else createRoot(root).render(app);
