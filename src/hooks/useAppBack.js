import { useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { getAppBackDelta } from '../services/appNavigation';

export default function useAppBack() {
  const location = useLocation();
  const navigate = useNavigate();

  return useCallback(() => {
    const delta = getAppBackDelta(location);
    if (delta != null) {
      navigate(delta);
      return;
    }
    navigate('/', { replace: true });
  }, [location, navigate]);
}
