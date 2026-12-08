
import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useDemoMode } from '@/context/DemoModeContext';
import { Button } from '@/components/ui/button';

const DemoModeFallback: React.FC = () => {
  const navigate = useNavigate();
  const { enableDemo } = useDemoMode();
  
  const handleDemoMode = () => {
    enableDemo();
    navigate('/'); // Changed from '/library' to '/' (homepage)
  };
  
  return (
    <div className="mt-6 p-4 border border-dashed border-gray-600 rounded-md text-center">
      <h4 className="text-sm font-medium text-gray-400 mb-2">Not ready yet?</h4>
      <p className="text-xs text-gray-500 mb-3">
        Look around first: the front page has a sample shelf of made-up games, and on a computer you can walk into the store.
      </p>
      <Button 
        variant="ghost" 
        onClick={handleDemoMode}
        size="sm"
        className="text-unplayed-pink hover:text-unplayed-pink hover:bg-unplayed-pink/10"
      >
        ◀ LOOK AROUND FIRST
      </Button>
    </div>
  );
};

export default DemoModeFallback;
