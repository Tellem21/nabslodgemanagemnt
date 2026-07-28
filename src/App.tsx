/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { initializeDb, addAuditLog, getFormattedDateTime, seedDatabase, getUsers } from './data';
import { User, Role, Branch } from './types';
import LoginPortal from './components/LoginPortal';
import ManagerDashboard from './components/ManagerDashboard';
import ReceptionistDashboard from './components/ReceptionistDashboard';
import { ToastProvider } from './components/ToastContext';
import { db, auth, handleFirestoreError, OperationType } from './firebase';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, getDoc, setDoc, query, collection, where, getDocs } from 'firebase/firestore';
import { ShieldAlert, Network, X } from 'lucide-react';

async function fetchClientPublicIp(): Promise<string> {
  try {
    const res = await fetch('https://api.ipify.org?format=json');
    if (res.ok) {
      const json = await res.json();
      return (json.ip || '').trim();
    } else {
      const fallbackRes = await fetch('https://icanhazip.com/');
      if (fallbackRes.ok) {
        const text = await fallbackRes.text();
        return text.trim();
      }
    }
  } catch (ipErr) {
    console.error("Error fetching client public IP:", ipErr);
  }
  return '';
}

const ipCache: Record<string, string> = {};

async function fetchAllowedBranchIp(branch: 'Ayigya' | 'Annex'): Promise<string> {
  const cacheKey = `nabslodge_allowed_ip_${branch}`;
  const docId = branch === 'Ayigya' ? 'ayigya_config' : 'annex_config';
  
  // Try to get from local memory or localStorage cache first
  const cachedValue = ipCache[branch] || localStorage.getItem(cacheKey);
  
  // Revalidation function (runs in the background)
  const revalidate = async () => {
    try {
      let resolvedIp = '';
      const configSnap = await getDoc(doc(db, 'settings', docId));
      if (configSnap.exists()) {
        const data = configSnap.data();
        if (data.allowedIp) {
          resolvedIp = data.allowedIp.trim();
        }
      }
      
      if (!resolvedIp) {
        // Fallback to settings/global
        const globalSnap = await getDoc(doc(db, 'settings', 'global'));
        if (globalSnap.exists()) {
          const data = globalSnap.data();
          if (branch === 'Ayigya' && data.ayigyaIp) {
            resolvedIp = data.ayigyaIp.trim();
          } else if (branch === 'Annex' && data.annexIp) {
            resolvedIp = data.annexIp.trim();
          }
        }
      }
      
      if (resolvedIp) {
        ipCache[branch] = resolvedIp;
        localStorage.setItem(cacheKey, resolvedIp);
        console.log(`[SWR IP Cache] Revalidated allowed IP for ${branch}: ${resolvedIp}`);
      }
    } catch (err) {
      console.warn(`[SWR IP Cache] Background revalidation failed for ${branch} configuration:`, err);
    }
  };

  if (cachedValue) {
    // Run revalidation asynchronously in the background so it doesn't block
    revalidate();
    console.log(`[SWR IP Cache] Serving cached allowed IP for ${branch}: ${cachedValue}`);
    return cachedValue;
  }

  // If no cached value, perform a blocking fetch and update cache
  try {
    const configSnap = await getDoc(doc(db, 'settings', docId));
    if (configSnap.exists()) {
      const data = configSnap.data();
      if (data.allowedIp) {
        const ip = data.allowedIp.trim();
        ipCache[branch] = ip;
        localStorage.setItem(cacheKey, ip);
        return ip;
      }
    }
  } catch (err) {
    console.warn(`[SWR IP Cache] Blocking config fetch failed for ${branch}:`, err);
  }

  // Fallback settings/global
  try {
    const globalSnap = await getDoc(doc(db, 'settings', 'global'));
    if (globalSnap.exists()) {
      const data = globalSnap.data();
      let ip = '';
      if (branch === 'Ayigya' && data.ayigyaIp) {
        ip = data.ayigyaIp.trim();
      } else if (branch === 'Annex' && data.annexIp) {
        ip = data.annexIp.trim();
      }
      if (ip) {
        ipCache[branch] = ip;
        localStorage.setItem(cacheKey, ip);
        return ip;
      }
    }
  } catch (err) {
    console.warn("[SWR IP Cache] Blocking settings/global fallback failed:", err);
  }

  // Local storage fallback
  try {
    const localSettings = localStorage.getItem('globalSettings_local');
    if (localSettings) {
      const parsed = JSON.parse(localSettings);
      let ip = '';
      if (branch === 'Ayigya' && parsed.ayigyaIp) ip = parsed.ayigyaIp.trim();
      if (branch === 'Annex' && parsed.annexIp) ip = parsed.annexIp.trim();
      if (ip) {
        ipCache[branch] = ip;
        localStorage.setItem(cacheKey, ip);
        return ip;
      }
    }
  } catch (err) {
    console.warn("[SWR IP Cache] Local storage fallback check failed:", err);
  }

  // Final hardcoded defaults
  const hardcoded = branch === 'Ayigya' ? '197.251.48.92' : '197.251.12.45';
  ipCache[branch] = hardcoded;
  localStorage.setItem(cacheKey, hardcoded);
  return hardcoded;
}

export default function App() {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem('nabslodge_dark_mode');
    // Default to false (light mode: "Modern blue and white theme" first, with toggle)
    return saved === 'true';
  });

  const [ipBlockError, setIpBlockError] = useState<string | null>(null);
  const [ipBlockDetails, setIpBlockDetails] = useState<{
    clientIp: string;
    expectedIp: string;
    branch: string;
  } | null>(null);

  const handleAuthFailure = async (message: string, clientIp: string, expectedIp: string, branch: string) => {
    await auth.signOut();
    localStorage.removeItem('nabslodge_active_session');
    setCurrentUser(null);
    setIpBlockError(message);
    setIpBlockDetails({
      clientIp,
      expectedIp,
      branch
    });
  };

  useEffect(() => {
    // Safely seed and instantiate the database state on mount
    initializeDb();
    
    // Check if user has an existing session (for quick reloading/convenience)
    const savedUser = localStorage.getItem('nabslodge_active_session');
    if (savedUser) {
      try {
        setCurrentUser(JSON.parse(savedUser));
      } catch (e) {
        localStorage.removeItem('nabslodge_active_session');
      }
    }

    // Run seedDatabase and fetch/sync user profile when authenticated to prevent permission errors
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (user) {
        // Run seedDatabase asynchronously to not block authentication flow
        seedDatabase();

        const cacheKey = `nabslodge_user_profile_${user.uid}`;
        const cachedUserStr = localStorage.getItem(cacheKey) || localStorage.getItem('nabslodge_active_session');
        let cachedUser: User | null = null;
        if (cachedUserStr) {
          try {
            const parsed = JSON.parse(cachedUserStr);
            if (parsed && parsed.id === user.uid) {
              cachedUser = parsed;
              setCurrentUser(parsed);
              console.log("[SWR User Cache] Restored stale user profile:", parsed.name);
            }
          } catch (e) {}
        }

        try {
          const userDocRef = doc(db, 'users', user.uid);
          const userDocSnap = await getDoc(userDocRef);
          let userData: any = null;
          let userDocFound = false;

          if (userDocSnap.exists()) {
            userData = userDocSnap.data();
            userDocFound = true;
          } else {
            // Fallback search by email in users collection
            const email = user.email || '';
            const q = query(collection(db, 'users'), where('email', '==', email.toLowerCase().trim()));
            const querySnap = await getDocs(q);
            if (!querySnap.empty) {
              userData = querySnap.docs[0].data();
              userDocFound = true;
              // Sync it to their proper uid document
              try {
                await setDoc(userDocRef, userData);
              } catch (syncErr) {
                console.error("Failed to sync email-based document to uid:", syncErr);
              }
            }
          }

          let loggedInUser: User | null = null;

          if (userDocFound && userData) {
            const roleStr = (userData.role || '').toLowerCase().trim();
            let resolvedRole: Role | null = null;
            if (roleStr === 'manager') {
              resolvedRole = 'Manager';
            } else if (roleStr === 'receptionist') {
              resolvedRole = 'Receptionist';
            }

            if (resolvedRole) {
              if (resolvedRole === 'Receptionist') {
                const assignedBranch = (userData.branch as Branch) || 'Annex';
                const allowedBranchIp = await fetchAllowedBranchIp(assignedBranch);

                const useSimulation = localStorage.getItem('nabslodge_use_simulation') === 'true';
                const simulatedIp = localStorage.getItem('nabslodge_simulated_ip') || '';

                let clientIp = '';
                if (useSimulation && simulatedIp) {
                  clientIp = simulatedIp.trim();
                } else {
                  clientIp = await fetchClientPublicIp();
                }

                if (clientIp !== allowedBranchIp) {
                  console.warn("IP Check failed on session restore:", clientIp, "vs expected", allowedBranchIp);
                  await handleAuthFailure(
                    "Access Denied: Your current network IP address does not match the designated security profile for this branch location.",
                    clientIp || 'unknown',
                    allowedBranchIp,
                    assignedBranch
                  );
                  setIsAuthReady(true);
                  return;
                }
              }

              loggedInUser = {
                id: user.uid,
                email: user.email || userData.email,
                name: userData.name || user.displayName || 'User',
                role: resolvedRole,
                branch: userData.branch,
                assignedBranch: userData.branch,
                createdAt: userData.createdAt || getFormattedDateTime()
              };
            }
          } else {
            // Fallback to auto-seed / auto-login for chief managers to prevent lockout
            const email = (user.email || '').toLowerCase().trim();
            if (email === 'manager@nabslodge.com' || email === 'sualahtellem@gmail.com') {
              const managerName = email === 'sualahtellem@gmail.com' ? 'Sualah Tellem' : 'Chief Sualah Tellem';
              const newUserData = {
                email: email,
                name: managerName,
                role: 'manager',
                createdAt: getFormattedDateTime()
              };

              try {
                await setDoc(userDocRef, newUserData);
                loggedInUser = {
                  id: user.uid,
                  email: email,
                  name: managerName,
                  role: 'Manager',
                  createdAt: newUserData.createdAt
                };
              } catch (seedingErr) {
                console.error("Failed to seed manager Firestore profile:", seedingErr);
              }
            }
          }

          if (loggedInUser) {
            setCurrentUser(loggedInUser);
            localStorage.setItem(cacheKey, JSON.stringify(loggedInUser));
            localStorage.setItem('nabslodge_active_session', JSON.stringify(loggedInUser));
            console.log("[SWR User Cache] Revalidated and updated user profile:", loggedInUser.name);
          } else {
            // Account does not have an approved role, log them out or clear session
            setCurrentUser(null);
            localStorage.removeItem(cacheKey);
            localStorage.removeItem('nabslodge_active_session');
          }
        } catch (err) {
          console.warn("[SWR User Cache] Error revalidating user profile on auth change, keeping stale cached profile if present:", err);
          if (cachedUser) {
            setCurrentUser(cachedUser);
          } else {
            // Ultimate resilience fallback: match local initial users list by email
            try {
              const localUsers = getUsers();
              const matchedLocal = localUsers.find(u => u.email.toLowerCase().trim() === (user.email || '').toLowerCase().trim());
              if (matchedLocal) {
                const mappedRole = matchedLocal.role;
                const localProfile: User = {
                  id: user.uid,
                  email: user.email || matchedLocal.email,
                  name: matchedLocal.name,
                  role: mappedRole,
                  branch: matchedLocal.branch,
                  createdAt: matchedLocal.createdAt || getFormattedDateTime()
                };
                setCurrentUser(localProfile);
                localStorage.setItem(cacheKey, JSON.stringify(localProfile));
                localStorage.setItem('nabslodge_active_session', JSON.stringify(localProfile));
                console.log("[SWR User Cache] Ultimate fallback resolved local user profile:", localProfile.name);
              }
            } catch (fallbackErr) {
              console.error("[SWR User Cache] Ultimate fallback resolution failed:", fallbackErr);
            }
          }
        }
      } else {
        // If there is no Firebase Auth user, they shouldn't be logged in!
        setCurrentUser(null);
        localStorage.removeItem('nabslodge_active_session');
      }
      setIsAuthReady(true);
    });

    return () => unsubscribe();
  }, []);

  useEffect(() => {
    localStorage.setItem('nabslodge_dark_mode', String(isDarkMode));
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDarkMode]);

  const runBackgroundCloseOut = async () => {
    let retries = 3;
    let delay = 1000;

    while (retries > 0) {
      try {
        // 1. Calculate previous month ID (e.g. 2026-06 if today is July 2026)
        const d = new Date();
        d.setMonth(d.getMonth() - 1);
        const prevYear = d.getFullYear();
        const prevMonth = String(d.getMonth() + 1).padStart(2, '0');
        const prevMonthId = `${prevYear}-${prevMonth}`;

        console.log(`[Background Close-Out] Checking monthly report existence for ${prevMonthId}...`);
        const reportDocRef = doc(db, 'monthly_reports', prevMonthId);
        let reportDocSnap;
        try {
          reportDocSnap = await getDoc(reportDocRef);
          console.log(`[Background Close-Out] Successfully checked monthly report existence. Exists: ${reportDocSnap.exists()}`);
        } catch (getDocErr: any) {
          console.warn(`[Background Close-Out] ERROR checking monthly report existence for ${prevMonthId}:`, getDocErr);
          handleFirestoreError(getDocErr, OperationType.GET, `monthly_reports/${prevMonthId}`);
        }

        if (reportDocSnap && !reportDocSnap.exists()) {
          console.log(`[Background Close-Out] Report for ${prevMonthId} does not exist. Running calculation...`);
          
          // Fetch bookings
          console.log(`[Background Close-Out] Fetching bookings...`);
          let bookingsSnap;
          try {
            bookingsSnap = await getDocs(collection(db, 'bookings'));
            console.log(`[Background Close-Out] Successfully fetched ${bookingsSnap.size} bookings.`);
          } catch (bookingsErr: any) {
            console.warn(`[Background Close-Out] ERROR fetching bookings:`, bookingsErr);
            handleFirestoreError(bookingsErr, OperationType.GET, 'bookings');
          }

          const bookingsList: any[] = [];
          if (bookingsSnap) {
            bookingsSnap.forEach((docSnap) => {
              const data = docSnap.data();
              bookingsList.push({
                id: docSnap.id,
                ...data,
                totalPrice: Number(data.totalPrice) || 0
              });
            });
          }

          // Filter bookings for previous month
          const filteredBookings = bookingsList.filter(
            b => b.status !== 'Cancelled' && b.checkInDate && b.checkInDate.startsWith(prevMonthId)
          );

          const totalRevenue = filteredBookings.reduce((sum, b) => sum + b.totalPrice, 0);
          const annexRevenue = filteredBookings.filter(b => b.branch === 'Annex').reduce((sum, b) => sum + b.totalPrice, 0);
          const ayigyaRevenue = filteredBookings.filter(b => b.branch === 'Ayigya').reduce((sum, b) => sum + b.totalPrice, 0);
          const totalBookingsCount = filteredBookings.length;

          // Fetch rooms
          console.log(`[Background Close-Out] Fetching rooms...`);
          let roomsSnap;
          try {
            roomsSnap = await getDocs(collection(db, 'rooms'));
            console.log(`[Background Close-Out] Successfully fetched ${roomsSnap.size} rooms.`);
          } catch (roomsErr: any) {
            console.warn(`[Background Close-Out] ERROR fetching rooms:`, roomsErr);
            handleFirestoreError(roomsErr, OperationType.GET, 'rooms');
          }

          const roomsList: any[] = [];
          if (roomsSnap) {
            roomsSnap.forEach((docSnap) => {
              roomsList.push(docSnap.data());
            });
          }

          const daysInMonth = new Date(prevYear, d.getMonth() + 1, 0).getDate();
          const totalBookedNights = filteredBookings.reduce((sum, b) => {
            const start = new Date(b.checkInDate);
            const end = new Date(b.checkOutDate);
            const diffTime = end.getTime() - start.getTime();
            const nights = Math.max(1, Math.ceil(diffTime / (1000 * 60 * 60 * 24)));
            return sum + nights;
          }, 0);

          const averageOccupancyRate = Math.min(
            100,
            Math.round((totalBookedNights / (Math.max(1, roomsList.length) * daysInMonth)) * 100)
          ) || 0;

          // Save new document to 'monthly_reports'
          const reportData = {
            totalRevenue,
            annexRevenue,
            ayigyaRevenue,
            totalBookingsCount,
            averageOccupancyRate,
            closedAt: getFormattedDateTime(),
            closedBy: 'System (Automated Background Close-Out)'
          };

          console.log(`[Background Close-Out] Saving monthly report for ${prevMonthId}...`);
          try {
            await setDoc(reportDocRef, reportData);
            console.log(`[Background Close-Out] Successfully saved monthly report.`);
          } catch (saveReportErr: any) {
            console.warn(`[Background Close-Out] ERROR saving monthly report for ${prevMonthId}:`, saveReportErr);
            handleFirestoreError(saveReportErr, OperationType.WRITE, `monthly_reports/${prevMonthId}`);
          }

          // Save audit log
          const logId = `log_${Math.random().toString(36).substring(2, 11)}`;
          console.log(`[Background Close-Out] Saving audit log ${logId}...`);
          try {
            await setDoc(doc(db, 'auditLogs', logId), {
              timestamp: getFormattedDateTime(),
              userId: 'system',
              userName: 'System',
              userRole: 'Manager',
              branch: 'Global',
              action: 'Automated Close Out Month',
              details: `Automated close out check finalized financial and occupancy report for month ${prevMonthId}. Total Revenue: GH₵${totalRevenue.toFixed(2)}, Bookings: ${totalBookingsCount}, Occupancy: ${averageOccupancyRate}%.`
            });
            console.log(`[Background Close-Out] Successfully saved audit log.`);
          } catch (saveLogErr: any) {
            console.warn(`[Background Close-Out] ERROR saving audit log ${logId}:`, saveLogErr);
            handleFirestoreError(saveLogErr, OperationType.WRITE, `auditLogs/${logId}`);
          }

          console.log(`[Background Close-Out] Automated close out complete for ${prevMonthId}.`);
        } else if (reportDocSnap) {
          console.log(`[Background Close-Out] Previous month report for ${prevMonthId} already exists. Skipping.`);
        }
        break; // break loop on success
      } catch (error: any) {
        console.warn(`[Background Close-Out] Attempt failed (retries left: ${retries - 1}):`, error);
        retries--;
        if (retries === 0) {
          console.warn("[Background Close-Out] Error running check:", error);
        } else {
          await new Promise((resolve) => setTimeout(resolve, delay));
          delay *= 1.5;
        }
      }
    }
  };

  useEffect(() => {
    if (currentUser && currentUser.role === 'Manager' && isAuthReady && auth.currentUser) {
      runBackgroundCloseOut();
    }
  }, [currentUser, isAuthReady]);

  const handleLoginSuccess = async (firebaseUser: any, email: string, simulatedIp: string, useSimulation: boolean) => {
    // 1. Retrieve the user's document from Firestore
    const userDocRef = doc(db, 'users', firebaseUser.uid);
    let userData: any = null;
    let userDocFound = false;

    try {
      const userDocSnap = await getDoc(userDocRef);
      if (userDocSnap.exists()) {
        userData = userDocSnap.data();
        userDocFound = true;
      } else {
        // Fallback search by email in users collection
        const q = query(collection(db, 'users'), where('email', '==', email.toLowerCase().trim()));
        const querySnap = await getDocs(q);
        if (!querySnap.empty) {
          userData = querySnap.docs[0].data();
          userDocFound = true;
          // Sync it to their proper uid document
          try {
            await setDoc(userDocRef, userData);
          } catch (syncErr) {
            console.error("Failed to sync email-based document to uid:", syncErr);
          }
        }
      }
    } catch (readErr: any) {
      console.error("Failed to fetch user document from Firestore:", readErr);
    }

    let userRole: Role | undefined = undefined;
    let userBranch: Branch | undefined = undefined;
    let userName = firebaseUser.displayName || email.split('@')[0];

    if (userDocFound && userData) {
      const roleStr = (userData.role || '').toLowerCase().trim();
      if (roleStr === 'manager') {
        userRole = 'Manager';
      } else if (roleStr === 'receptionist') {
        userRole = 'Receptionist';
        userBranch = userData.branch as Branch || 'Annex';
      } else {
        // Handle undefined or invalid roles gracefully with an error message
        throw new Error(`Access Denied: Invalid role "${userData.role}" assigned to your profile.`);
      }
      userName = userData.name || userName;
    } else {
      // Fallback to auto-seed / auto-login for chief managers to prevent lockout
      const lowerEmail = email.toLowerCase().trim();
      if (lowerEmail === 'manager@nabslodge.com' || lowerEmail === 'sualahtellem@gmail.com') {
        userRole = 'Manager';
        userName = lowerEmail === 'sualahtellem@gmail.com' ? 'Sualah Tellem' : 'Chief Sualah Tellem';
        try {
          await setDoc(userDocRef, {
            email: lowerEmail,
            name: userName,
            role: 'manager',
            createdAt: getFormattedDateTime()
          });
        } catch (seedingErr) {
          console.error("Failed to seed manager Firestore profile:", seedingErr);
        }
      } else {
        // Handle undefined/unapproved roles gracefully with an error message
        throw new Error('Access Denied: Your account does not have an approved role profile in the system.');
      }
    }

    // Gracefully handle undefined roles if any other paths result in it
    if (!userRole) {
      throw new Error('Access Denied: Your profile role is undefined or not recognized in the system.');
    }

    let loggedInIp: string | undefined = undefined;

    // If Receptionist, verify IP access control
    if (userRole === 'Receptionist') {
      const assignedBranch = userBranch || 'Annex';
      const allowedBranchIp = await fetchAllowedBranchIp(assignedBranch);

      let clientIP = '';
      if (useSimulation) {
        clientIP = simulatedIp.trim();
      } else {
        clientIP = await fetchClientPublicIp();
      }

      const cleanClientIP = clientIP.trim();
      loggedInIp = cleanClientIP;

      if (cleanClientIP !== allowedBranchIp) {
        await handleAuthFailure(
          "Access Denied: Your current network IP address does not match the designated security profile for this branch location.",
          cleanClientIP || 'unknown',
          allowedBranchIp,
          assignedBranch
        );
        throw new Error("Access Denied: Your current network IP address does not match the designated security profile for this branch location.");
      }

      userBranch = assignedBranch;
    }

    const activeUser: User = {
      id: firebaseUser.uid,
      email: firebaseUser.email || email,
      name: userName,
      role: userRole,
      branch: userBranch,
      assignedBranch: userBranch,
      createdAt: getFormattedDateTime(),
      ip: loggedInIp
    };

    addAuditLog(
      activeUser.id,
      activeUser.name,
      activeUser.role,
      activeUser.branch || 'Global',
      'User Authentication',
      `${activeUser.role} ${activeUser.name} logged in successfully via Firebase.`
    );

    setCurrentUser(activeUser);
    localStorage.setItem('nabslodge_active_session', JSON.stringify(activeUser));
  };

  const handleLogout = () => {
    setCurrentUser(null);
    localStorage.removeItem('nabslodge_active_session');
  };

  const toggleTheme = () => {
    setIsDarkMode(prev => !prev);
  };

  return (
    <ToastProvider>
      {!isAuthReady ? (
        <div className="bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-50 transition-colors duration-200 min-h-screen w-full flex items-center justify-center">
          <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
        </div>
      ) : !currentUser ? (
        <LoginPortal onLoginSuccess={handleLoginSuccess as any} isDarkMode={isDarkMode} onToggleTheme={toggleTheme} />
      ) : currentUser.role === 'Manager' ? (
        <ManagerDashboard currentUser={currentUser} onLogout={handleLogout} isDarkMode={isDarkMode} onToggleTheme={toggleTheme} />
      ) : (
        <ReceptionistDashboard currentUser={currentUser} onLogout={handleLogout} isDarkMode={isDarkMode} onToggleTheme={toggleTheme} />
      )}

      {/* Prominent alert modal advising the receptionist to connect to the official branch network */}
      {ipBlockError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm font-sans animate-fade-in">
          <div className="bg-white dark:bg-zinc-900 border-2 border-red-500 rounded-3xl max-w-md w-full overflow-hidden shadow-2xl relative">
            <div className="bg-red-500 text-white px-6 py-4 flex items-center gap-3">
              <ShieldAlert className="w-6 h-6 animate-pulse shrink-0" />
              <div>
                <h3 className="font-extrabold text-sm tracking-wider uppercase">Security Violation</h3>
                <p className="text-xs opacity-90">IP Access Validation Failed</p>
              </div>
            </div>
            
            <div className="p-6 space-y-4">
              <div className="flex justify-center py-2 text-red-500">
                <Network className="w-16 h-16 animate-bounce" />
              </div>
              
              <div className="space-y-2">
                <h4 className="text-base font-bold text-center text-slate-950 dark:text-white">
                  Access Denied
                </h4>
                <p className="text-xs text-slate-500 dark:text-zinc-400 text-center leading-relaxed">
                  Your current network IP address does not match the designated security profile for this branch location. You must connect to the official branch network to proceed.
                </p>
              </div>

              {ipBlockDetails && (
                <div className="bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-2xl p-4 font-mono text-[11px] space-y-2">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Branch Assignment:</span>
                    <span className="font-bold text-slate-800 dark:text-zinc-200">{ipBlockDetails.branch}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Your Current IP:</span>
                    <span className="font-bold text-red-500">{ipBlockDetails.clientIp}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Required Branch IP:</span>
                    <span className="font-bold text-emerald-500">{ipBlockDetails.expectedIp}</span>
                  </div>
                </div>
              )}

              <div className="flex flex-col gap-2 pt-2">
                <button
                  onClick={() => {
                    setIpBlockError(null);
                    setIpBlockDetails(null);
                  }}
                  className="w-full bg-red-600 hover:bg-red-500 text-white font-bold py-3 px-4 rounded-xl text-xs uppercase tracking-wider transition-all shadow-md active:scale-95 cursor-pointer flex items-center justify-center gap-2"
                >
                  <X className="w-4 h-4" /> Dismiss Warning
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </ToastProvider>
  );
}

