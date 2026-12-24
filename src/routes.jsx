import { Broken, Shell } from './App';

// One route for everything: <Routes> in Shell picks the page. This kind of router can hold a move back until someone has been asked.
export const routes = [{ path: '*', element: <Shell />, errorElement: <Broken /> }];
