'use client';

import { createContext, useContext } from 'react';

/* go(href, link): opens another part of the site in place. `link` is what was pressed. */
export const NavContext = createContext(null);
export const useNavigate = () => useContext(NavContext);
