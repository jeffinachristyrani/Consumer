import { createContext, useContext } from 'react';

export const BasketContext = createContext(null);

export function useBasket() {
  const ctx = useContext(BasketContext);
  if (!ctx) {
    throw new Error('useBasket must be used inside a <BasketProvider>');
  }
  return ctx;
}
