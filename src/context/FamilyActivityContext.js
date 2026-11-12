import { createContext, useContext } from 'react';
import { emptyActivity } from '../lib/familyActivity.js';
export const FamilyActivityContext = createContext({ ...emptyActivity, seen: () => {}, refresh: () => {} });
export const useFamilyActivity = () => useContext(FamilyActivityContext);
