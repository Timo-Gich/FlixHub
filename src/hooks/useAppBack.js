import { useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { hasPreviousAppEntry } from '../services/appNavigation';

export default function useAppBack() {
  const location = useLocation();
  const navigate = useNavigate();

  return useCallback(() => {
    if (hasPreviousAppEntry(location.key)) {
      navigate(-1);
      return;
    }
    navigate('/', { replace: true });
  }, [location.key, navigate]);
}
