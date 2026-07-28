/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { getUsers, addAuditLog, getFormattedDateTime } from '../data';
import { User, Role, Branch } from '../types';
import { Shield, Key, Eye, EyeOff, MapPin, Building, Sparkles, Sun, Moon, AlertTriangle, Network, Globe, HelpCircle, Activity } from 'lucide-react';
import { motion } from 'motion/react';
import { auth, db } from '../firebase';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { doc, getDoc, setDoc, getDocs, collection, query, where } from 'firebase/firestore';

interface LoginPortalProps {
  onLoginSuccess: (firebaseUser: any, email: string, simulatedIp: string, useSimulation: boolean) => Promise<void>;
  isDarkMode: boolean;
  onToggleTheme: () => void;
}

export default function LoginPortal({ onLoginSuccess, isDarkMode, onToggleTheme }: LoginPortalProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [isLocked, setIsLocked] = useState(false);
  const [lockoutTimer, setLockoutTimer] = useState(0);
  const [shake, setShake] = useState(false);

  const [detectedIp, setDetectedIp] = useState<string>('');
  const [simulatedIp, setSimulatedIp] = useState<string>(() => {
    return localStorage.getItem('nabslodge_simulated_ip') || '';
  });
  const [useSimulation, setUseSimulation] = useState<boolean>(() => {
    return localStorage.getItem('nabslodge_use_simulation') === 'true';
  });

  // Trigger shake animation
  const triggerShake = () => {
    setShake(true);
    setTimeout(() => setShake(false), 500);
  };

  React.useEffect(() => {
    localStorage.setItem('nabslodge_use_simulation', String(useSimulation));
  }, [useSimulation]);

  React.useEffect(() => {
    localStorage.setItem('nabslodge_simulated_ip', simulatedIp);
  }, [simulatedIp]);

  React.useEffect(() => {
    const detect = async () => {
      try {
        const res = await fetch('https://api.ipify.org?format=json');
        if (res.ok) {
          const json = await res.json();
          if (json.ip) {
            setDetectedIp(json.ip);
            if (!localStorage.getItem('nabslodge_simulated_ip')) {
              setSimulatedIp(json.ip);
            }
          }
        } else {
          setDetectedIp('197.251.12.45');
          if (!localStorage.getItem('nabslodge_simulated_ip')) {
            setSimulatedIp('197.251.12.45');
          }
        }
      } catch (err) {
        setDetectedIp('197.251.12.45');
        if (!localStorage.getItem('nabslodge_simulated_ip')) {
          setSimulatedIp('197.251.12.45');
        }
        console.warn("Public IP detection service unavailable, fallback applied:", err);
      }
    };
    detect();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLocked) return;

    setError('');
    
    if (!email.trim() || !password) {
      setError('Please provide both email address and password.');
      triggerShake();
      return;
    }

    setIsLoading(true);
    
    try {
      // 1. First, authenticate with Firebase Auth
      const userCredential = await signInWithEmailAndPassword(auth, email, password);
      const firebaseUser = userCredential.user;
      
      // 2. Delegate retrieving user's document, verifying role, and authorizing branch access to App.tsx
      await onLoginSuccess(firebaseUser, email, simulatedIp, useSimulation);
      
      setIsLoading(false);
      setFailedAttempts(0);
    } catch (err: any) {
      setIsLoading(false);
      triggerShake();
      const newAttempts = failedAttempts + 1;
      setFailedAttempts(newAttempts);
      
      // Format Firebase error message or use custom thrown error from App.tsx
      let errorMessage = 'Authentication failed. Please check your credentials.';
      if (err.code === 'auth/user-not-found' || err.code === 'auth/invalid-credential') {
         errorMessage = 'No user found or incorrect password.';
      } else if (err.code === 'auth/too-many-requests') {
         errorMessage = 'Too many failed attempts. Please try again later.';
      } else if (err.message) {
         errorMessage = err.message;
      }
      
      setError(errorMessage);

      if (newAttempts >= 3) {
        setIsLocked(true);
        setLockoutTimer(30); // 30 seconds lockout
        
        let secondsLeft = 30;
        const interval = setInterval(() => {
          secondsLeft -= 1;
          setLockoutTimer(secondsLeft);
          if (secondsLeft <= 0) {
            clearInterval(interval);
            setIsLocked(false);
            setFailedAttempts(0);
            setError('');
          }
        }, 1000);
      }
    }
  };

  const fillCredentials = (em: string, pw: string) => {
    if (isLocked) return;
    setEmail(em);
    setPassword(pw);
    setError('');
  };

  return (
    <div className="bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-50 transition-colors duration-200 min-h-screen w-full flex flex-col justify-between p-4 sm:p-6 md:p-8 relative overflow-hidden font-sans">
      {/* Abstract ambient backdrop glow */}
      {isDarkMode ? (
        <>
          <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] bg-blue-500/10 rounded-full blur-[120px] pointer-events-none" />
          <div className="absolute bottom-10 right-10 w-[300px] h-[300px] bg-blue-600/5 rounded-full blur-[100px] pointer-events-none" />
        </>
      ) : (
        <>
          <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] bg-blue-500/10 rounded-full blur-[120px] pointer-events-none" />
          <div className="absolute bottom-10 right-10 w-[300px] h-[300px] bg-indigo-500/5 rounded-full blur-[100px] pointer-events-none" />
        </>
      )}

      {/* Header / Brand */}
      <header className="w-full max-w-7xl mx-auto flex items-center justify-between z-10 py-2">
        <div className="flex items-center gap-3">
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold text-lg shadow-lg ${
            isDarkMode 
              ? 'bg-blue-600 text-white shadow-blue-500/20' 
              : 'bg-blue-600 text-white shadow-blue-500/20'
          }`}>
            N
          </div>
          <div>
            <span className={`font-bold tracking-wider block text-sm ${
              isDarkMode ? 'text-blue-400' : 'text-blue-600'
            }`}>NABSLODGE</span>
            <span className={`text-xs font-mono tracking-widest block uppercase -mt-1 ${
              isDarkMode ? 'text-zinc-400' : 'text-slate-500'
            }`}>Management Portal</span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {/* Theme Toggle Button */}
          <button
            onClick={onToggleTheme}
            className={`p-2.5 rounded-xl border flex items-center justify-center transition-all cursor-pointer ${
              isDarkMode 
                ? 'bg-zinc-900 border-zinc-800 text-blue-400 hover:bg-zinc-800' 
                : 'bg-white border-slate-200 text-blue-600 shadow-sm hover:bg-slate-50'
            }`}
            title={isDarkMode ? "Switch to Modern Blue & White Theme" : "Switch to Dark Theme"}
          >
            {isDarkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <div className={`hidden sm:flex items-center gap-2 border rounded-full px-4 py-1.5 text-xs ${
            isDarkMode 
              ? 'bg-zinc-900/80 border-zinc-800/80 text-zinc-400' 
              : 'bg-white/80 border-slate-200 text-slate-500 shadow-sm'
          }`}>
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            Unified Gateway Active
          </div>
        </div>
      </header>

      {/* Main Grid */}
      <main className="w-full max-w-5xl mx-auto my-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-center z-10 py-8">
        
        {/* Left Column: Brand Context / Instructions */}
        <div className="lg:col-span-7 flex flex-col gap-6 text-left lg:pr-6">
          <span className={`inline-flex self-start items-center gap-1.5 px-3 py-1 border rounded-full text-xs font-medium ${
            isDarkMode 
              ? 'bg-blue-500/10 border-blue-500/20 text-blue-400' 
              : 'bg-blue-50/80 border-blue-100 text-blue-600'
          }`}>
            <Sparkles className="w-3.5 h-3.5" /> Portal v2.6 • Kumasi, Ghana
          </span>
          <h1 className={`text-3xl sm:text-4xl md:text-5xl font-extrabold tracking-tight leading-tight ${
            isDarkMode ? 'text-white' : 'text-slate-900'
          }`}>
            One Portal.<br />
            <span className={`text-transparent bg-clip-text bg-gradient-to-r ${
              isDarkMode ? 'from-blue-400 to-blue-600' : 'from-blue-600 to-indigo-600'
            }`}>
              Two Prime Locations.
            </span>
          </h1>
          <p className={`text-sm sm:text-base max-w-lg leading-relaxed ${
            isDarkMode ? 'text-zinc-400' : 'text-slate-600'
          }`}>
            Welcome to Nabslodge’s unified administrative center. Log in with your credentials to automatically open your designated operations panel for <strong className={isDarkMode ? 'text-zinc-200' : 'text-slate-800'}>Annex (KNUST-Bomso)</strong> or <strong className={isDarkMode ? 'text-zinc-200' : 'text-slate-800'}>Ayigya (SG Mall)</strong>.
          </p>

          {/* Quick Click Seed Credentials Panel */}
          <div className={`border rounded-2xl p-5 mt-2 ${
            isDarkMode ? 'bg-zinc-900/60 border-zinc-800' : 'bg-white border-slate-200/80 shadow-sm'
          }`}>
            <div className="flex items-center gap-2 mb-3">
              <Shield className={`w-4 h-4 ${isDarkMode ? 'text-blue-450' : 'text-blue-600'}`} />
              <h2 className={`text-xs font-mono uppercase tracking-widest font-semibold ${
                isDarkMode ? 'text-zinc-300' : 'text-slate-700'
              }`}>
                Available Accounts (Click to Autofill)
              </h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <button
                onClick={() => fillCredentials('manager@nabslodge.com', 'password')}
                className={`group flex flex-col p-3 border rounded-xl transition-all text-left cursor-pointer ${
                  isDarkMode 
                    ? 'bg-zinc-950/80 hover:bg-blue-500/10 border-zinc-800 hover:border-blue-500/30' 
                    : 'bg-slate-50 hover:bg-blue-50 border-slate-200/60 hover:border-blue-200'
                }`}
              >
                <div className={`text-xs font-bold transition-colors ${
                  isDarkMode ? 'text-blue-400 group-hover:text-blue-300' : 'text-blue-600 group-hover:text-blue-700'
                }`}>Manager (Global)</div>
                <div className="text-[11px] text-slate-400 dark:text-zinc-500 mt-1 font-mono">email: manager@nabslodge.com</div>
                <div className="text-[11px] text-slate-400 dark:text-zinc-500 font-mono">pw: password</div>
              </button>

              <button
                onClick={() => fillCredentials('annex_rec@nabslodge.com', 'password123')}
                className={`group flex flex-col p-3 border rounded-xl transition-all text-left cursor-pointer ${
                  isDarkMode 
                    ? 'bg-zinc-950/80 hover:bg-blue-500/10 border-zinc-800 hover:border-blue-500/30' 
                    : 'bg-slate-50 hover:bg-blue-50 border-slate-200/60 hover:border-blue-200'
                }`}
              >
                <div className={`text-xs font-bold transition-colors ${
                  isDarkMode ? 'text-blue-400 group-hover:text-blue-300' : 'text-blue-600 group-hover:text-blue-700'
                }`}>Annex Reception</div>
                <div className="text-[11px] text-slate-400 dark:text-zinc-500 mt-1 font-mono">email: annex_rec@nabslodge.com</div>
                <div className="text-[11px] text-slate-400 dark:text-zinc-500 font-mono">pw: password123</div>
              </button>

              <button
                onClick={() => fillCredentials('ayigya_rec@nabslodge.com', 'password456')}
                className={`group flex flex-col p-3 border rounded-xl transition-all text-left cursor-pointer ${
                  isDarkMode 
                    ? 'bg-zinc-950/80 hover:bg-blue-500/10 border-zinc-800 hover:border-blue-500/30' 
                    : 'bg-slate-50 hover:bg-blue-50 border-slate-200/60 hover:border-blue-200'
                }`}
              >
                <div className={`text-xs font-bold transition-colors ${
                  isDarkMode ? 'text-blue-400 group-hover:text-blue-300' : 'text-blue-600 group-hover:text-blue-700'
                }`}>Ayigya Reception</div>
                <div className="text-[11px] text-slate-400 dark:text-zinc-500 mt-1 font-mono">email: ayigya_rec@nabslodge.com</div>
                <div className="text-[11px] text-slate-400 dark:text-zinc-500 font-mono">pw: password456</div>
              </button>
            </div>
          </div>
        </div>

        {/* Right Column: Beautiful Login Card */}
        <div className="lg:col-span-5">
          <motion.div 
            animate={shake ? { x: [-10, 10, -10, 10, 0] } : {}}
            transition={{ duration: 0.4 }}
            className={`border rounded-3xl p-6 sm:p-8 shadow-2xl relative transition-all ${
            isDarkMode ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-slate-200'
          }`}>
            <div className={`absolute top-0 right-8 -translate-y-1/2 px-3 py-1 border rounded-full text-[11px] font-mono uppercase tracking-widest ${
              isDarkMode ? 'bg-zinc-950 border-zinc-800 text-zinc-400' : 'bg-slate-100 border-slate-200 text-slate-500'
            }`}>
              SECURE SSO
            </div>

            <div className="mb-6 text-center lg:text-left">
              <h3 className={`text-lg font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>System Sign-In</h3>
              <p className={`text-xs mt-1 ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>
                Enter your role-associated credentials to initiate session tokens.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className={`block text-xs font-mono uppercase tracking-wider mb-1.5 ${
                  isDarkMode ? 'text-zinc-400' : 'text-slate-500'
                }`}>
                  Email Address
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400 dark:text-zinc-500">
                    <Building className="w-4 h-4" />
                  </div>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Enter assigned email"
                    disabled={isLocked}
                    className={`block w-full pl-10 pr-3 py-2.5 border rounded-xl text-sm transition-all font-mono focus:outline-none focus:ring-2 disabled:opacity-50 disabled:cursor-not-allowed ${
                      isDarkMode 
                        ? 'bg-zinc-950 border-zinc-800 text-white placeholder-zinc-600 focus:border-blue-500 focus:ring-blue-500/15' 
                        : 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400 focus:border-blue-500 focus:ring-blue-500/15'
                    }`}
                  />
                </div>
              </div>

              <div>
                <label className={`block text-xs font-mono uppercase tracking-wider mb-1.5 ${
                  isDarkMode ? 'text-zinc-400' : 'text-slate-500'
                }`}>
                  Password
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400 dark:text-zinc-500">
                    <Key className="w-4 h-4" />
                  </div>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••"
                    disabled={isLocked}
                    className={`block w-full pl-10 pr-10 py-2.5 border rounded-xl text-sm transition-all font-mono focus:outline-none focus:ring-2 disabled:opacity-50 disabled:cursor-not-allowed ${
                      isDarkMode 
                        ? 'bg-zinc-950 border-zinc-800 text-white placeholder-zinc-600 focus:border-blue-500 focus:ring-blue-500/15' 
                        : 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400 focus:border-blue-500 focus:ring-blue-500/15'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 dark:text-zinc-500 hover:text-slate-600 dark:hover:text-zinc-300"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {error && (
                <div className="p-3 bg-red-500/10 border border-red-200 dark:border-red-900/80 rounded-xl text-xs text-red-600 dark:text-red-400 leading-relaxed font-mono">
                  ⚠ {error}
                </div>
              )}

              <button
                type="submit"
                disabled={isLoading || isLocked}
                className={`w-full flex items-center justify-center gap-2 py-3 active:scale-[0.98] font-bold rounded-xl text-sm transition-all shadow-lg cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                  isDarkMode 
                    ? 'bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white shadow-blue-500/10' 
                    : 'bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white shadow-blue-500/10'
                }`}
              >
                {isLoading ? (
                  <div className={`w-5 h-5 border-2 rounded-full animate-spin ${
                    isDarkMode ? 'border-white border-t-transparent' : 'border-white border-t-transparent'
                  }`} />
                ) : isLocked ? (
                  <span>Locked out. Wait {lockoutTimer}s</span>
                ) : (
                  <span>Authenticate & Enter</span>
                )}
              </button>
            </form>

            {/* Network Security Inspector */}
            <div className={`mt-6 pt-4 border-t ${isDarkMode ? 'border-zinc-800/80' : 'border-slate-100'} text-xs space-y-3`}>
              <div className="flex items-center justify-between text-[11px] font-mono">
                <span className="text-slate-500 dark:text-zinc-400 flex items-center gap-1">
                  <Globe className="w-3.5 h-3.5 text-blue-500" /> Detected Public IP:
                </span>
                <span className="font-bold text-slate-700 dark:text-zinc-300">
                  {detectedIp || 'Scanning network...'}
                </span>
              </div>

              <div className={`p-3 rounded-2xl ${isDarkMode ? 'bg-zinc-950/40 border border-zinc-850' : 'bg-slate-50 border border-slate-100'} space-y-2`}>
                <div className="flex items-center justify-between">
                  <label className="text-[10px] font-mono uppercase tracking-wider font-bold text-slate-500 dark:text-zinc-400 flex items-center gap-1.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={useSimulation}
                      onChange={(e) => setUseSimulation(e.target.checked)}
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    Enable IP Simulator
                  </label>
                  <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded uppercase font-mono ${
                    useSimulation 
                      ? 'bg-amber-500/10 text-amber-500 border border-amber-500/20' 
                      : 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20'
                  }`}>
                    {useSimulation ? 'Simulating' : 'Real Ingress'}
                  </span>
                </div>

                {useSimulation && (
                  <div className="space-y-1.5">
                    <input
                      type="text"
                      value={simulatedIp}
                      onChange={(e) => setSimulatedIp(e.target.value)}
                      placeholder="Simulate IP address..."
                      className={`block w-full px-2.5 py-1.5 rounded-lg text-xs font-mono focus:outline-none ${
                        isDarkMode ? 'bg-zinc-900 border border-zinc-800 text-white' : 'bg-white border border-slate-200 text-slate-700'
                      }`}
                    />
                    <div className="flex flex-wrap gap-1 pt-1">
                      <button
                        type="button"
                        onClick={() => setSimulatedIp('197.251.12.45')}
                        className="text-[9px] font-mono px-2 py-0.5 rounded bg-blue-500/10 hover:bg-blue-500/25 text-blue-500 transition-all cursor-pointer"
                      >
                        Set Annex IP (197.251.12.45)
                      </button>
                      <button
                        type="button"
                        onClick={() => setSimulatedIp('197.251.48.92')}
                        className="text-[9px] font-mono px-2 py-0.5 rounded bg-blue-500/10 hover:bg-blue-500/25 text-blue-500 transition-all cursor-pointer"
                      >
                        Set Ayigya IP (197.251.48.92)
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className={`border-t mt-4 pt-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-[11px] ${
              isDarkMode ? 'border-zinc-800/80 text-zinc-500' : 'border-slate-100 text-slate-400'
            }`}>
              <span className="flex items-center gap-1">
                <MapPin className={`w-3.5 h-3.5 ${isDarkMode ? 'text-blue-400' : 'text-blue-500'}`} />
                Dual-Branch Router Online
              </span>
              <span>Encrypted Session Storage</span>
            </div>
          </motion.div>
        </div>
      </main>

      {/* Footer */}
      <footer className={`w-full max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between border-t pt-4 mt-8 z-10 text-xs ${
        isDarkMode ? 'border-zinc-900 text-zinc-600' : 'border-slate-200/60 text-slate-400'
      }`}>
        <p>© 2026 Nabslodge. All rights reserved. | Web app developed by SUALAH TELLEM (0553189032)</p>
        <div className="flex gap-4 mt-2 sm:mt-0">
          <span className="font-mono">IP: SECURE PORTAL</span>
          <span>•</span>
          <span>Security & Standards Compliant</span>
        </div>
      </footer>
    </div>
  );
}
