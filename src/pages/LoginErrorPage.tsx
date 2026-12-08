
import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import AuthErrorHandler from '@/components/AuthErrorHandler';
import { motion } from 'framer-motion';
import { Loader2, AlertCircle } from 'lucide-react';
import { useAuth, AuthStatus } from '@/context/AuthContext';
import { AuthLayout } from '@/layouts';
import { authErrorMessage, cleanAuthErrorCode } from '@/lib/auth-errors';

const LoginErrorPage = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  
  const { status } = useAuth();
  const [countdown, setCountdown] = useState(10);

  // Error details from the URL. Only the code is used, mapped to fixed text:
  // showing free text from a link let anyone put their own message on our domain.
  const errorCode = cleanAuthErrorCode(searchParams.get('error_code') || searchParams.get('error'));
  const errorMessage = authErrorMessage(errorCode);
  const rawId = searchParams.get('error_id');
  const errorId = rawId && /^[\w-]{1,64}$/.test(rawId) ? rawId : null;
    
  // Auto-redirect countdown
  useEffect(() => {
    if (countdown > 0) {
      const timer = setTimeout(() => setCountdown(countdown - 1), 1000);
      return () => clearTimeout(timer);
    } else {
      navigateToHome();
    }
  }, [countdown]);

  const navigateToHome = () => {
    navigate('/', { replace: true });
    toast("Back at the front", {
      description: 'You can sign in again from here.',
    });
  };
  
  const handleRetry = () => {
    navigate('/auth', { replace: true });
  };

  // Detect token generation errors specifically
  const isTokenError = errorCode === 'token_generation_error' || 
                       errorMessage.toLowerCase().includes('token') || 
                       errorMessage.toLowerCase().includes('jwt');

  return (
    <AuthLayout>
      <motion.div 
        initial={{ y: 20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ delay: 0.3, duration: 0.4 }}
        className="w-full"
      >
        <div className="terminal-container mb-8">
          <h1 className="terminal-header text-2xl mb-6 text-gray-300">Sign-in didn't work</h1>
          
          <div className="space-y-6">
            <AuthErrorHandler 
              errorCode={errorCode} 
              errorMessage={errorMessage} 
              errorId={errorId} 
              onRetry={handleRetry}
              className="mb-6"
            />
            
            {isTokenError && (
              <motion.div 
                className="p-4 border border-unplayed-amber/30 rounded-md bg-black/50"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.6 }}
              >
                <div className="flex items-start space-x-3">
                  <AlertCircle className="h-5 w-5 text-unplayed-amber mt-0.5" />
                  <div>
                    <h3 className="text-sm font-medium text-unplayed-amber mb-1">Your session couldn't be created</h3>
                    <p className="text-xs text-gray-400 mb-3">
                      Your sign-in went through, but we couldn't start your session. 
                      A few things that usually fix it:
                    </p>
                    <ul className="text-xs text-gray-400 list-disc pl-5 space-y-1">
                      <li>Clear this site's data in your browser</li>
                      <li>Try using a different browser</li>
                      <li>If the issue persists, email unplayed.wtf@gmail.com with this ID: {errorId || 'N/A'}</li>
                    </ul>
                  </div>
                </div>
              </motion.div>
            )}
            
            <div className="terminal-box p-4 bg-gray-900/50 rounded-md mt-6">
              <div className="flex items-center justify-between">
                <div className="text-sm text-gray-400">
                  <span>Back to the front in </span> 
                  <span className="text-unplayed-mint font-mono">{countdown}</span>
                  <span> seconds…</span>
                </div>
                
                <Button 
                  variant="ghost" 
                  size="sm"
                  onClick={navigateToHome}
                  className="h-7 text-xs"
                >
                  <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                  Skip
                </Button>
              </div>
            </div>
          </div>
        </div>
      </motion.div>
    </AuthLayout>
  );
};

export default LoginErrorPage;
