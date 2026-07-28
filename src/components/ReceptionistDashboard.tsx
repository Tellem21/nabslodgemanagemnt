/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { 
  User, Room, Booking, AuditLog, Branch, RoomStatus, BookingStatus, PaymentStatus, Role 
} from '../types';
import { 
  getRooms, getBookings, getLogs, createBooking, checkoutBooking, updateBookingPayment, addAuditLog, updateRoomStatus, getFormattedDateTime
} from '../data';
import { 
  LogOut, UserPlus, Wrench, Plus,  Bed, Calendar, Phone, CheckCircle, Clock, Grid, Filter, 
  Search, Receipt, PlusCircle, Printer, UserCheck, UserMinus, Info, AlertTriangle, Shield, MapPin, X, Sun, Moon, Sliders, RefreshCw, LayoutGrid, Table, Menu, ChevronLeft, ChevronRight
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useToast } from './ToastContext';
import { DateRangePicker } from './DateRangePicker';
import { getThemeClasses, getRoomStatusClasses } from '../utils/theme';
import { db, auth } from '../firebase';
import { doc, setDoc, collection, query, where, onSnapshot, serverTimestamp, writeBatch } from 'firebase/firestore';
import { RoomBookingCalendar } from './RoomBookingCalendar';
import { FutureStayCalendar } from './FutureStayCalendar';
import { WalkInActivityLedger } from './WalkInActivityLedger';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';

function approximateOklchToRgb(oklchStr: string): string {
  try {
    const clean = oklchStr.trim();
    if (clean.includes('from') || clean.includes('var(')) {
      return 'rgb(128, 128, 128)';
    }
    
    // Extract numbers using regex
    const matches = clean.match(/oklch\(\s*([0-9.]+%?)\s+([0-9.]+%?)\s+([0-9.]+%?)(?:\s*\/\s*([0-9.]+%?))?\s*\)/);
    if (!matches) {
      const matchesComma = clean.match(/oklch\(\s*([0-9.]+%?)\s*,\s*([0-9.]+%?)\s*,\s*([0-9.]+%?)(?:\s*,\s*([0-9.]+%?))?\s*\)/);
      if (!matchesComma) {
        return 'rgb(128, 128, 128)';
      }
      return convertParsed(matchesComma[1], matchesComma[2], matchesComma[3], matchesComma[4]);
    }
    
    return convertParsed(matches[1], matches[2], matches[3], matches[4]);
  } catch (e) {
    return 'rgb(128, 128, 128)';
  }

  function convertParsed(lStr: string, cStr: string, hStr: string, aStr?: string): string {
    let l = lStr.endsWith('%') ? parseFloat(lStr) / 100 : parseFloat(lStr);
    let c = cStr.endsWith('%') ? parseFloat(cStr) / 100 : parseFloat(cStr);
    let h = hStr.endsWith('%') ? parseFloat(hStr) / 100 * 360 : parseFloat(hStr);
    let a = aStr ? (aStr.endsWith('%') ? parseFloat(aStr) / 100 : parseFloat(aStr)) : 1;

    if (isNaN(l)) l = 0.5;
    if (isNaN(c)) c = 0.1;
    if (isNaN(h)) h = 0;
    if (isNaN(a)) a = 1;

    if (c < 0.01) {
      const gray = Math.round(l * 255);
      return a === 1 ? `rgb(${gray}, ${gray}, ${gray})` : `rgba(${gray}, ${gray}, ${gray}, ${a})`;
    }

    const hslHue = (h - 29 + 360) % 360;
    const s = Math.min(100, Math.max(0, c * 400));
    const sat = s / 100;
    
    const k = (n: number) => (n + hslHue / 30) % 12;
    const f = (n: number) => l - sat * Math.min(l, 1 - l) * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    
    const r = Math.round(Math.min(255, Math.max(0, f(0) * 255)));
    const g = Math.round(Math.min(255, Math.max(0, f(8) * 255)));
    const b = Math.round(Math.min(255, Math.max(0, f(4) * 255)));

    return a === 1 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${a})`;
  }
}

function approximateOklabToRgb(oklabStr: string): string {
  try {
    const clean = oklabStr.trim();
    if (clean.includes('from') || clean.includes('var(')) {
      return 'rgb(128, 128, 128)';
    }
    const matches = clean.match(/oklab\(\s*([0-9.]+%?)\s+([0-9.-]+%?)\s+([0-9.-]+%?)(?:\s*\/\s*([0-9.]+%?))?\s*\)/) ||
                    clean.match(/oklab\(\s*([0-9.]+%?)\s*,\s*([0-9.-]+%?)\s*,\s*([0-9.-]+%?)(?:\s*,\s*([0-9.]+%?))?\s*\)/);
    if (!matches) {
      return 'rgb(128, 128, 128)';
    }
    let lStr = matches[1];
    let aVal = matches[4];
    let l = lStr.endsWith('%') ? parseFloat(lStr) / 100 : parseFloat(lStr);
    let alpha = aVal ? (aVal.endsWith('%') ? parseFloat(aVal) / 100 : parseFloat(aVal)) : 1;
    if (isNaN(l)) l = 0.5;
    if (isNaN(alpha)) alpha = 1;

    const gray = Math.round(Math.min(255, Math.max(0, l * 255)));
    return alpha === 1 ? `rgb(${gray}, ${gray}, ${gray})` : `rgba(${gray}, ${gray}, ${gray}, ${alpha})`;
  } catch (e) {
    return 'rgb(128, 128, 128)';
  }
}

function sanitizeCssColors(cssText: string): string {
  if (!cssText) return cssText;
  return cssText
    .replace(/oklch\([^)]+\)/g, (match) => approximateOklchToRgb(match))
    .replace(/oklab\([^)]+\)/g, (match) => approximateOklabToRgb(match));
}

function sanitizeClonedDoc(clonedDoc: Document) {
  const styles = clonedDoc.querySelectorAll('style');
  styles.forEach((styleEl) => {
    if (styleEl.textContent && (styleEl.textContent.includes('oklch') || styleEl.textContent.includes('oklab'))) {
      styleEl.textContent = sanitizeCssColors(styleEl.textContent);
    }
  });
  const allElements = clonedDoc.querySelectorAll('*');
  allElements.forEach((el) => {
    const htmlEl = el as HTMLElement;
    if (htmlEl.style && htmlEl.style.cssText) {
      if (htmlEl.style.cssText.includes('oklch') || htmlEl.style.cssText.includes('oklab')) {
        htmlEl.style.cssText = sanitizeCssColors(htmlEl.style.cssText);
      }
    }
  });
}

async function executeWithOklchSafeStyles<T>(action: () => Promise<T>): Promise<T> {
  const originalStyles: { element: HTMLStyleElement; content: string }[] = [];
  const tempStyleElements: HTMLStyleElement[] = [];
  const disabledLinks: HTMLLinkElement[] = [];

  try {
    const styleElements = Array.from(document.querySelectorAll('style'));
    for (const styleEl of styleElements) {
      const content = styleEl.textContent || '';
      if (content.includes('oklch') || content.includes('oklab')) {
        originalStyles.push({ element: styleEl, content });
        styleEl.textContent = sanitizeCssColors(content);
      }
    }

    const linkElements = Array.from(document.querySelectorAll('link[rel="stylesheet"]')) as HTMLLinkElement[];
    for (const linkEl of linkElements) {
      try {
        const href = linkEl.href;
        if (href) {
          const response = await fetch(href);
          if (response.ok) {
            let cssText = await response.text();
            if (cssText.includes('oklch') || cssText.includes('oklab')) {
              cssText = sanitizeCssColors(cssText);
              
              const tempStyle = document.createElement('style');
              tempStyle.setAttribute('data-temp-oklch-safe', 'true');
              tempStyle.textContent = cssText;
              document.head.appendChild(tempStyle);
              tempStyleElements.push(tempStyle);

              linkEl.disabled = true;
              disabledLinks.push(linkEl);
            }
          }
        }
      } catch (err) {
        console.warn('Could not process link stylesheet for oklch/oklab safety:', err);
      }
    }

    return await action();
  } finally {
    for (const item of originalStyles) {
      item.element.textContent = item.content;
    }

    for (const tempStyle of tempStyleElements) {
      if (tempStyle.parentNode) {
        tempStyle.parentNode.removeChild(tempStyle);
      }
    }

    for (const linkEl of disabledLinks) {
      linkEl.disabled = false;
    }
  }
}

interface ReceptionistDashboardProps {
  currentUser: User;
  onLogout: () => void;
  isDarkMode: boolean;
  onToggleTheme: () => void;
}

export default function ReceptionistDashboard({ currentUser, onLogout, isDarkMode, onToggleTheme }: ReceptionistDashboardProps) {
  const branch: Branch = currentUser.branch || 'Annex';
  const { addToast } = useToast();
  
  const triggerPrint = (elementId?: string, title: string = 'Hotel Document') => {
    let targetEl: HTMLElement | null = null;
    if (elementId) {
      targetEl = document.getElementById(elementId);
    }
    if (!targetEl) {
      targetEl = document.getElementById('print-invoice-sheet') || 
                 document.getElementById('checkout-receipt-card');
    }

    if (targetEl) {
      try {
        const printWin = window.open('', '_blank', 'width=850,height=950');
        if (printWin) {
          printWin.document.open();
          printWin.document.write(`
            <!DOCTYPE html>
            <html>
              <head>
                <meta charset="UTF-8" />
                <title>${title}</title>
                <style>
                  @page {
                    size: 80mm auto;
                    margin: 0;
                  }
                  * { box-sizing: border-box; }
                  body {
                    font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
                    color: #000 !important;
                    background: #fff !important;
                    padding: 8px;
                    margin: 0;
                    width: 76mm;
                    font-size: 11px;
                  }
                  h1 { font-size: 16px !important; margin: 4px 0 !important; }
                  h2, h3, h4, h5, h6 { font-size: 12px !important; margin: 4px 0 !important; }
                  p, span, div { font-size: 10px !important; color: #000 !important; }
                  table { width: 100%; border-collapse: collapse; margin: 8px 0; font-size: 10px !important; }
                  th, td { border: 1px solid #d1d5db; padding: 4px 6px !important; text-align: left; }
                  th { background-color: #f3f4f6; font-weight: 600; }
                  .flex, .grid, [class*="flex-"], [class*="grid-"] {
                    display: flex !important;
                    flex-direction: column !important;
                    gap: 4px !important;
                  }
                  .no-print, button, [data-html2canvas-ignore] { display: none !important; }
                </style>
              </head>
              <body>
                ${targetEl.innerHTML}
                <script>
                  window.onload = function() {
                    setTimeout(function() {
                      window.focus();
                      window.print();
                    }, 250);
                  };
                </script>
              </body>
            </html>
          `);
          printWin.document.close();
          return;
        }
      } catch (e) {
        console.warn('Pop-up window print blocked, falling back to in-page print:', e);
      }

      const printStyle = document.createElement('style');
      printStyle.id = 'active-print-style-sheet';
      printStyle.innerHTML = `
        @media print {
          @page {
            size: 80mm auto;
            margin: 0;
          }
          body > * { display: none !important; }
          #${targetEl.id} {
            display: block !important;
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 76mm !important;
            margin: 0 !important;
            padding: 8px !important;
            background: #ffffff !important;
            color: #000000 !important;
            box-shadow: none !important;
          }
          #${targetEl.id} * {
            visibility: visible !important;
          }
          .no-print, button, [data-html2canvas-ignore] { display: none !important; }
        }
      `;
      document.head.appendChild(printStyle);
    }

    try {
      window.focus();
      window.print();
    } catch (e) {
      console.error(e);
      addToast('Print Triggered', 'info', 'Use the "Save PDF" button if browser print is blocked.');
    } finally {
      setShowPrintInvoiceModal(false);
      setShowPrintPreviewModal(false);
      setShowBookingModal(false);
      setShowInvoiceModal(false);
      setShowArrivalModal(false);
      setShowFutureStayModal(false);
      setIsCheckingIn(false);
      setIsProcessingAction(false);

      setTimeout(() => {
        const existingStyle = document.getElementById('active-print-style-sheet');
        if (existingStyle) existingStyle.remove();
      }, 2000);
    }
  };

  const handlePrint = () => {
    triggerPrint();
  };

  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  // Live state representing the specific branch's view of the database
  const [rooms, setRooms] = useState<Room[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [isCheckingOut, setIsCheckingOut] = useState(false);
  const [isCheckingIn, setIsCheckingIn] = useState(false);
  const [isProcessingAction, setIsProcessingAction] = useState(false);

  // Future Stay & Front Desk Search state
  const [searchFutureBookings, setSearchFutureBookings] = useState('');
  const [futureStatusFilter, setFutureStatusFilter] = useState<'All' | 'Active' | 'Pending Review' | 'Checked-In' | 'No Show' | 'Completed'>('All');

  // Book Future Stay Modal State
  const [showFutureStayModal, setShowFutureStayModal] = useState(false);
  const [futureGuestName, setFutureGuestName] = useState('');
  const [futureGuestPhone, setFutureGuestPhone] = useState('');
  const [futureGuestEmail, setFutureGuestEmail] = useState('');
  const [futureRoomId, setFutureRoomId] = useState('');
  const [futureCheckIn, setFutureCheckIn] = useState('');
  const [futureCheckOut, setFutureCheckOut] = useState('');
  const [futureAmountPaid, setFutureAmountPaid] = useState<number>(0);
  const [futureStayError, setFutureStayError] = useState('');
  const [activePopover, setActivePopover] = useState<'checkin' | 'checkout' | null>(null);
  const [showRoomWarning, setShowRoomWarning] = useState<'checkin' | 'checkout' | null>(null);
  const [futureIsOccasion, setFutureIsOccasion] = useState(false);
  const [futureGuestCount, setFutureGuestCount] = useState('1');
  const [isShiftProtocolOpen, setIsShiftProtocolOpen] = useState(true);

  // Arrival Walk-In Balance Modal State
  const [showArrivalModal, setShowArrivalModal] = useState(false);
  const [arrivalBooking, setArrivalBooking] = useState<Booking | null>(null);
  const [arrivalAmountReceived, setArrivalAmountReceived] = useState<number>(0);

  // Search & Filter state
  const [roomStatusFilter, setRoomStatusFilter] = useState<'All' | RoomStatus>('All');
  const [searchQuery, setSearchQuery] = useState('');

  // Tab control
  const [activeTab, setActiveTab] = useState<'rooms' | 'reservations' | 'history' | 'activityLedger'>('rooms');
  // Room board view mode (Grid vs Table)
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');

  // Booking history search & filters
  const [historySearch, setHistorySearch] = useState('');
  const [todayBookingSearch, setTodayBookingSearch] = useState("");
  const [historyStatusFilter, setHistoryStatusFilter] = useState<'All' | BookingStatus>('All');
  const [historyPaymentFilter, setHistoryPaymentFilter] = useState<'All' | PaymentStatus>('All');
  const [historyStartDate, setHistoryStartDate] = useState('');
  const [historyEndDate, setHistoryEndDate] = useState('');

  // Inline Reservation Form State
  const [resRoomId, setResRoomId] = useState(() => localStorage.getItem('draft_resRoomId') || '');
  const [resGuestName, setResGuestName] = useState(() => localStorage.getItem('draft_resGuestName') || '');
  const [resGuestContact, setResGuestContact] = useState(() => localStorage.getItem('draft_resGuestContact') || '');
  const [resCheckIn, setResCheckIn] = useState(() => {
    const draft = localStorage.getItem('draft_resCheckIn');
    if (draft) return draft;
    const today = new Date();
    const savedCheckInTime = localStorage.getItem('globalCheckInTime') || '14:00';
    const [inHour, inMinute] = savedCheckInTime.split(':').map(Number);
    today.setHours(inHour, inMinute, 0, 0);
    const tzOffset = today.getTimezoneOffset() * 60000;
    return new Date(today.getTime() - tzOffset).toISOString().slice(0, 16);
  });
  const [resCheckOut, setResCheckOut] = useState(() => {
    const draft = localStorage.getItem('draft_resCheckOut');
    if (draft) return draft;
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const savedCheckOutTime = localStorage.getItem('globalCheckOutTime') || '12:00';
    const [outHour, outMinute] = savedCheckOutTime.split(':').map(Number);
    tomorrow.setHours(outHour, outMinute, 0, 0);
    const tzOffset = tomorrow.getTimezoneOffset() * 60000;
    return new Date(tomorrow.getTime() - tzOffset).toISOString().slice(0, 16);
  });
  const [resPayment, setResPayment] = useState<PaymentStatus>(() => (localStorage.getItem('draft_resPayment') as PaymentStatus) || 'Paid');
  const [resError, setResError] = useState('');
  const [showCalendarPopover, setShowCalendarPopover] = useState(false);
  const [showBookingCalendarPopover, setShowBookingCalendarPopover] = useState(false);
  const [showQuickCalendarPopover, setShowQuickCalendarPopover] = useState(false);
  const [globalCheckInTime, setGlobalCheckInTime] = useState(() => localStorage.getItem('globalCheckInTime') || '14:00');
  const [globalCheckOutTime, setGlobalCheckOutTime] = useState(() => localStorage.getItem('globalCheckOutTime') || '12:00');

  useEffect(() => {
    localStorage.setItem('draft_resRoomId', resRoomId);
    localStorage.setItem('draft_resGuestName', resGuestName);
    localStorage.setItem('draft_resGuestContact', resGuestContact);
    localStorage.setItem('draft_resCheckIn', resCheckIn);
    localStorage.setItem('draft_resCheckOut', resCheckOut);
    localStorage.setItem('draft_resPayment', resPayment);
  }, [resRoomId, resGuestName, resGuestContact, resCheckIn, resCheckOut, resPayment]);


  // Modals & Form states
  const [showBookingModal, setShowBookingModal] = useState(false);
  const [selectedRoom, setSelectedRoom] = useState<Room | null>(null);
  const [guestName, setGuestName] = useState('');
  const [guestContact, setGuestContact] = useState('');
  const [checkInDate, setCheckInDate] = useState('');
  const [checkOutDate, setCheckOutDate] = useState('');
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>('Paid');
  const [bookingIsOccasion, setBookingIsOccasion] = useState(false);
  const [bookingGuestCount, setBookingGuestCount] = useState('1');
  const [bookingError, setBookingError] = useState('');

  // Airtight State Machine States & Listeners
  const [activeBooking, setActiveBooking] = useState<Booking | null>(null);
  const [extensionFee, setExtensionFee] = useState<number>(0);
  const [guestEmail, setGuestEmail] = useState<string>('');
  const [totalRate, setTotalRate] = useState<number>(0);

  // Active Booking Real-Time Listener
  useEffect(() => {
    if (!selectedRoom) {
      setActiveBooking(null);
      return;
    }

    const q = query(
      collection(db, 'bookings'),
      where('roomId', '==', selectedRoom.id),
      where('branch', '==', branch)
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      let found: Booking | null = null;
      snapshot.forEach((docSnap) => {
        const b = docSnap.data() as Booking;
        b.id = docSnap.id;
        if (b.status !== 'checked_out' && b.status !== 'CheckedOut' && b.status !== 'Cancelled' && b.status !== 'No Show') {
          found = b;
        }
      });
      setActiveBooking(found);
    }, (error) => {
      console.error("Active booking snapshot error:", error);
      // Optional: alert for debug if the user is a manager
      if (currentUser.role === 'Manager') {
        addToast(`Debug: Active booking error. UID: ${currentUser.id}. Error: ${error.message}`, 'error');
      }
    });

    return () => unsubscribe();
  }, [selectedRoom, branch]);

  // Synchronize Form Inputs with Active Booking Document
  useEffect(() => {
    if (activeBooking) {
      setGuestName(activeBooking.guestName || '');
      setGuestContact(activeBooking.guestContact || '');
      setGuestEmail(activeBooking.guestEmail || '');
      setBookingGuestCount(String(activeBooking.guestCount || '1'));
      setBookingIsOccasion(Boolean(activeBooking.isOccasionBooking || activeBooking.isOccasion || false));
      setTotalRate(Number(activeBooking.totalRate || activeBooking.totalPrice || selectedRoom?.price || 0));
    } else if (selectedRoom) {
      setGuestName('');
      setGuestContact('');
      setGuestEmail('');
      setBookingGuestCount('1');
      setBookingIsOccasion(false);
      setTotalRate(selectedRoom.price);
    }
  }, [activeBooking, selectedRoom]);

  // --- THE AIRTIGHT 4-STEP STATE MACHINE MATRIX HANDLERS ---

  // Step 1: Lock Stay (Hold Room)
  const handleLockStay = async () => {
    if (!selectedRoom) return;
    setIsCheckingIn(true);
    try {
      const batch = writeBatch(db);
      const bookingId = `book_${Math.random().toString(36).substring(2, 11)}`;
      const bookingRef = doc(db, 'bookings', bookingId);
      const roomRef = doc(db, 'rooms', selectedRoom.id);

      if (!checkInDate || !checkOutDate) {
        throw new Error("Check-In and Check-Out dates are required.");
      }

      const cleanPhone = guestContact.replace(/\D/g, '');
      if (cleanPhone.length < 9) {
        throw new Error("Please enter a valid phone number.");
      }

      const isApartment = selectedRoom.roomType === '2 Bedroom Apartment' || selectedRoom.roomType === '3 Bedroom Apartment';
      let baseRate = selectedRoom.price;
      if (isApartment) {
        baseRate = bookingIsOccasion 
          ? (selectedRoom.occasionPrice || selectedRoom.occasionBookingPrice || 1000) 
          : (selectedRoom.normalPrice || selectedRoom.normalBookingPrice || 600);
      }

      const checkInDateParsed = new Date(`${checkInDate.split('T')[0]}T${globalCheckInTime}`);
      const checkOutDateParsed = new Date(`${checkOutDate.split('T')[0]}T${globalCheckOutTime}`);
      const days = Math.ceil((checkOutDateParsed.getTime() - checkInDateParsed.getTime()) / (1000 * 60 * 60 * 24)) || 1;
      const finalTotalPrice = baseRate * days;

      const userAssignedBranch = currentUser.assignedBranch || currentUser.branch || branch;

      const payload: any = {
        id: bookingId,
        roomId: selectedRoom.id,
        roomNumber: selectedRoom.roomNumber,
        branch: branch,
        lodgeBranch: userAssignedBranch,
        guestName: guestName.trim() || 'Guest Locked Hold',
        guestContact: cleanPhone,
        guestEmail: guestEmail.trim(),
        checkInDate: checkInDate,
        checkOutDate: checkOutDate,
        status: 'locked',
        totalPrice: finalTotalPrice,
        paymentStatus: 'Unpaid',
        receptionistId: auth.currentUser?.uid || currentUser.id,
        receptionistName: currentUser.name,
        createdAt: getFormattedDateTime(),
        dateCreated: serverTimestamp(),
        lockedAt: serverTimestamp(),
        lockedBy: auth.currentUser?.uid || currentUser.id,
        isOccasionBooking: isApartment ? Boolean(bookingIsOccasion) : false,
        guestCount: Number(bookingGuestCount) || 1,
        totalRate: Number(baseRate),
        roomType: selectedRoom.roomType,
      };

      batch.set(bookingRef, payload);
      batch.update(roomRef, { status: 'occupied_hold' });

      // Audit Log in batch
      const logId = `log_${Math.random().toString(36).substring(2, 11)}`;
      const logRef = doc(db, 'logs', logId);
      batch.set(logRef, {
        id: logId,
        timestamp: getFormattedDateTime(),
        userId: currentUser.id,
        userName: currentUser.name,
        userRole: currentUser.role,
        branch: branch,
        lodgeBranch: userAssignedBranch,
        action: 'Lock Stay',
        details: `Locked Room ${selectedRoom.roomNumber} for ${guestName || 'Hold'}`,
        dateCreated: serverTimestamp()
      });

      await batch.commit();

      addToast("Room Hold Complete", "success", `Room ${selectedRoom.roomNumber} has been locked successfully.`, 3000);
    } catch (error: any) {
      window.alert("Booking Engine Error: " + (error?.message || error));
    } finally {
      setIsCheckingIn(false);
    }
  };

  // Step 2: Initiate Check (Guest Intake & Registration)
  const handleInitiateCheck = async () => {
    console.log("handleInitiateCheck called", { activeBooking, selectedRoom });
    if (!activeBooking || !selectedRoom) {
        window.alert("Error: No active booking or selected room.");
        return;
    }
    setIsCheckingIn(true);
    try {
      const batch = writeBatch(db);
      const bookingRef = doc(db, 'bookings', activeBooking.id);

      if (!guestName.trim()) {
        throw new Error("Guest Name is required for Registration.");
      }
      const cleanPhone = guestContact.replace(/\D/g, '');
      if (cleanPhone.length < 9) {
        throw new Error("Valid Phone Number is required.");
      }

      const isApartment = selectedRoom.roomType === '2 Bedroom Apartment' || selectedRoom.roomType === '3 Bedroom Apartment';
      let baseRate = selectedRoom.price;
      if (isApartment) {
        baseRate = bookingIsOccasion 
          ? (selectedRoom.occasionPrice || selectedRoom.occasionBookingPrice || 1000) 
          : (selectedRoom.normalPrice || selectedRoom.normalBookingPrice || 600);
      }

      const userAssignedBranch = currentUser.assignedBranch || currentUser.branch || branch;

      const payload: any = {
        status: 'checking_in',
        checkInInitiatedAt: serverTimestamp(),
        guestVerified: true,
        guestName: guestName.trim(),
        guestContact: cleanPhone,
        guestEmail: guestEmail.trim(),
        roomId: selectedRoom.id,
        isOccasionBooking: isApartment ? Boolean(bookingIsOccasion) : false,
        guestCount: Number(bookingGuestCount) || 1,
        totalRate: Number(baseRate),
        roomType: selectedRoom.roomType,
        lodgeBranch: userAssignedBranch,
        dateCreated: serverTimestamp()
      };

      batch.update(bookingRef, payload);

      // Audit Log in batch
      const logId = `log_${Math.random().toString(36).substring(2, 11)}`;
      const logRef = doc(db, 'logs', logId);
      batch.set(logRef, {
        id: logId,
        timestamp: getFormattedDateTime(),
        userId: currentUser.id,
        userName: currentUser.name,
        userRole: currentUser.role,
        branch: branch,
        lodgeBranch: userAssignedBranch,
        action: 'Initiate Check-In',
        details: `Initiated check-in registration for ${guestName.trim()} in Room ${selectedRoom.roomNumber}`,
        dateCreated: serverTimestamp()
      });

      await batch.commit();

      addToast("Guest Checked In Setup", "success", `In-take registration initiated for Room ${selectedRoom.roomNumber}.`, 3000);
    } catch (error: any) {
      window.alert("Booking Engine Error: " + (error?.message || error));
    } finally {
      setIsCheckingIn(false);
    }
  };

  // Step 3: Confirm Paid (Reconcile Stay Finances)
  const handleConfirmPaid = async () => {
    console.log("handleConfirmPaid called", { activeBooking, selectedRoom });
    if (!activeBooking || !selectedRoom) {
        window.alert("Error: No active booking or selected room.");
        return;
    }
    setIsCheckingIn(true);
    try {
      const batch = writeBatch(db);
      const bookingRef = doc(db, 'bookings', activeBooking.id);
      const roomRef = doc(db, 'rooms', selectedRoom.id);

      const chargeAmount = Number(activeBooking.totalPrice || totalRate || selectedRoom.price);

      const isApartment = selectedRoom.roomType === '2 Bedroom Apartment' || selectedRoom.roomType === '3 Bedroom Apartment';
      let baseRate = selectedRoom.price;
      if (isApartment) {
        baseRate = bookingIsOccasion 
          ? (selectedRoom.occasionPrice || selectedRoom.occasionBookingPrice || 1000) 
          : (selectedRoom.normalPrice || selectedRoom.normalBookingPrice || 600);
      }

      const userAssignedBranch = currentUser.assignedBranch || currentUser.branch || branch;

      batch.update(bookingRef, {
        status: 'paid',
        paymentStatus: 'Paid',
        amountPaid: chargeAmount,
        roomId: selectedRoom.id,
        isOccasionBooking: isApartment ? Boolean(bookingIsOccasion) : false,
        guestCount: Number(bookingGuestCount) || 1,
        totalRate: Number(baseRate),
        roomType: selectedRoom.roomType,
        lodgeBranch: userAssignedBranch,
        dateCreated: serverTimestamp()
      });

      batch.update(roomRef, { status: 'Occupied' });

      const revId = `rev_${Math.random().toString(36).substring(2, 11)}`;
      const revRef = doc(db, 'RoomRevenue', revId);
      batch.set(revRef, {
        id: revId,
        bookingId: activeBooking.id,
        roomNumber: selectedRoom.roomNumber,
        roomType: selectedRoom.roomType,
        branch: branch,
        lodgeBranch: userAssignedBranch,
        guestName: guestName.trim() || activeBooking.guestName,
        amount: chargeAmount,
        receptionistId: auth.currentUser?.uid || currentUser.id,
        receptionistName: currentUser.name,
        revenueType: 'CheckInBalance',
        revenueSubType: 'Reconciled Stay Balance',
        timestamp: getFormattedDateTime(),
        dateCreated: serverTimestamp()
      });

      // Audit Log in batch
      const logId = `log_${Math.random().toString(36).substring(2, 11)}`;
      const logRef = doc(db, 'logs', logId);
      batch.set(logRef, {
        id: logId,
        timestamp: getFormattedDateTime(),
        userId: currentUser.id,
        userName: currentUser.name,
        userRole: currentUser.role,
        branch: branch,
        lodgeBranch: userAssignedBranch,
        action: 'Confirm Payment',
        details: `Confirmed payment of GH₵${chargeAmount.toFixed(2)} for ${guestName.trim()} in Room ${selectedRoom.roomNumber}`,
        dateCreated: serverTimestamp()
      });

      await batch.commit();

      addToast("Payment Reconciled", "success", `Finances fully cleared for Room ${selectedRoom.roomNumber}.`, 3000);
    } catch (error: any) {
      window.alert("Booking Engine Error: " + (error?.message || error));
    } finally {
      setIsCheckingIn(false);
    }
  };

  // Step 4: Check Out (Release & Reset Room)
  const handleCheckOut = async () => {
    if (!activeBooking || !selectedRoom) return;
    setIsCheckingIn(true);
    try {
      const batch = writeBatch(db);
      const bookingRef = doc(db, 'bookings', activeBooking.id);
      const roomRef = doc(db, 'rooms', selectedRoom.id);

      batch.update(roomRef, { status: 'vacant' });

      const isApartment = selectedRoom.roomType === '2 Bedroom Apartment' || selectedRoom.roomType === '3 Bedroom Apartment';
      let baseRate = selectedRoom.price;
      if (isApartment) {
        baseRate = bookingIsOccasion 
          ? (selectedRoom.occasionPrice || selectedRoom.occasionBookingPrice || 1000) 
          : (selectedRoom.normalPrice || selectedRoom.normalBookingPrice || 600);
      }

      const userAssignedBranch = currentUser.assignedBranch || currentUser.branch || branch;

      batch.update(bookingRef, {
        status: 'checked_out',
        actualCheckOutTime: serverTimestamp(),
        roomId: selectedRoom.id,
        isOccasionBooking: isApartment ? Boolean(bookingIsOccasion) : false,
        guestCount: Number(bookingGuestCount) || 1,
        totalRate: Number(baseRate),
        roomType: selectedRoom.roomType,
        lodgeBranch: userAssignedBranch,
        dateCreated: serverTimestamp()
      });

      if (Number(extensionFee) > 0) {
        const revId = `rev_${Math.random().toString(36).substring(2, 11)}`;
        const revRef = doc(db, 'RoomRevenue', revId);
        batch.set(revRef, {
          id: revId,
          bookingId: activeBooking.id,
          roomNumber: selectedRoom.roomNumber,
          roomType: selectedRoom.roomType,
          branch: branch,
          lodgeBranch: userAssignedBranch,
          guestName: guestName.trim() || activeBooking.guestName,
          amount: Number(extensionFee),
          receptionistId: auth.currentUser?.uid || currentUser.id,
          receptionistName: currentUser.name,
          revenueType: 'ExtensionFee',
          revenueSubType: 'Stay Extension Surcharge',
          timestamp: getFormattedDateTime(),
          dateCreated: serverTimestamp()
        });
      }

      // Audit Log in batch
      const logId = `log_${Math.random().toString(36).substring(2, 11)}`;
      const logRef = doc(db, 'logs', logId);
      batch.set(logRef, {
        id: logId,
        timestamp: getFormattedDateTime(),
        userId: currentUser.id,
        userName: currentUser.name,
        userRole: currentUser.role,
        branch: branch,
        lodgeBranch: userAssignedBranch,
        action: 'Complete Check-Out',
        details: `Completed check-out for ${guestName.trim()} in Room ${selectedRoom.roomNumber}. Surcharge: GH₵${Number(extensionFee).toFixed(2)}`,
        dateCreated: serverTimestamp()
      });

      await batch.commit();

      addToast("Check-Out Successful", "success", `Room ${selectedRoom.roomNumber} has been released and reset back to vacant.`, 3000);
      setShowBookingModal(false);
    } catch (error: any) {
      window.alert("Booking Engine Error: " + (error?.message || error));
    } finally {
      setIsCheckingIn(false);
    }
  };

  const getStateMachineStep = () => {
    if (!activeBooking) return 'vacant';
    const status = activeBooking.status;
    if (status === 'locked') return 'locked';
    if (status === 'checking_in') return 'checking_in';
    if (status === 'paid' || status === 'CheckedIn') return 'paid';
    return 'vacant';
  };

  // Walk-In Activity Billing states
  const [showWalkInModal, setShowWalkInModal] = useState(false);
  const [walkInGuestName, setWalkInGuestName] = useState('');
  const [walkInGuestPhone, setWalkInGuestPhone] = useState('');
  const [walkInServiceType, setWalkInServiceType] = useState('Photography Session');
  const [walkInTotalCharged, setWalkInTotalCharged] = useState('');
  const [walkInPaymentStatus, setWalkInPaymentStatus] = useState<'Paid' | 'Partial'>('Paid');
  const [walkInAmountPaid, setWalkInAmountPaid] = useState('');
  const [walkInError, setWalkInError] = useState('');
  const [isSavingWalkIn, setIsSavingWalkIn] = useState(false);
  const [arrivalPaymentPathway, setArrivalPaymentPathway] = useState<'payNow' | 'payLater'>('payNow');
  const [activityCatalog, setActivityCatalog] = useState<any[]>([]);

  // Active Checkout/Invoice State
  const [showInvoiceModal, setShowInvoiceModal] = useState(false);
  const [selectedBooking, setSelectedBooking] = useState<Booking | null>(null);
  const [checkoutNextStatus, setCheckoutNextStatus] = useState<RoomStatus>('Cleaning');
  const [checkoutSuccess, setCheckoutSuccess] = useState(false);
  const [applyLateCheckOutFee, setApplyLateCheckOutFee] = useState(false);
  const [lateCheckOutFee, setLateCheckOutFee] = useState<number>(() => {
    const saved = localStorage.getItem('globalSettings_local');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed.lateCheckOutFee !== undefined) return Number(parsed.lateCheckOutFee);
      } catch (e) {}
    }
    return 200;
  });

  const getModalNights = () => {
    if (!futureCheckIn || !futureCheckOut) return 0;
    const start = new Date(futureCheckIn);
    const end = new Date(futureCheckOut);
    if (isNaN(start.getTime()) || isNaN(end.getTime()) || end <= start) return 0;
    const diff = end.getTime() - start.getTime();
    return Math.ceil(diff / (1000 * 60 * 60 * 24));
  };

  const formatReadableDateTime = (dateTimeStr: string) => {
    if (!dateTimeStr) return "Select Date & Time";
    const d = new Date(dateTimeStr);
    if (isNaN(d.getTime())) return dateTimeStr;
    return d.toLocaleString('en-US', {
       month: 'short',
       day: 'numeric',
       year: 'numeric',
       hour: '2-digit',
       minute: '2-digit',
       hour12: true
    });
  };

  const formatDisplayDate = (dateStr: string) => {
    if (!dateStr) return '';
    const parts = dateStr.split('-');
    if (parts.length !== 3) return dateStr;
    const y = Number(parts[0]);
    const m = Number(parts[1]) - 1;
    const d = Number(parts[2]);
    const dateObj = new Date(y, m, d);
    if (isNaN(dateObj.getTime())) return dateStr;
    const day = dateObj.getDate();
    const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const monthStr = monthNames[dateObj.getMonth()];
    const yearStr = dateObj.getFullYear();
    return `${day} ${monthStr} ${yearStr}`;
  };

  const handleCheckInClick = () => {
    if (!futureRoomId) {
      setShowRoomWarning('checkin');
      setTimeout(() => setShowRoomWarning(null), 3000);
      return;
    }
    setActivePopover(activePopover === 'checkin' ? null : 'checkin');
  };

  const handleCheckOutClick = () => {
    if (!futureRoomId) {
      setShowRoomWarning('checkout');
      setTimeout(() => setShowRoomWarning(null), 3000);
      return;
    }
    setActivePopover(activePopover === 'checkout' ? null : 'checkout');
  };

  // Automated print invoice state
  const [showPrintInvoiceModal, setShowPrintInvoiceModal] = useState(false);
  const [invoiceBooking, setInvoiceBooking] = useState<Booking | null>(null);
  const [invoiceType, setInvoiceType] = useState<'CheckIn' | 'CheckOut'>('CheckIn');

  // Print Preview & Range Confirmation Dialog State
  const [showPrintPreviewModal, setShowPrintPreviewModal] = useState(false);
  const [printPreviewConfig, setPrintPreviewConfig] = useState<{
    elementId?: string;
    title: string;
    documentType: 'Invoice' | 'Receipt' | 'Report';
    invoiceNum?: string;
    guestName?: string;
    roomNumber?: string;
    checkInDate?: string;
    checkOutDate?: string;
    numberOfNights?: number;
    totalPrice?: number;
    paymentStatus?: string;
    bookingObj?: Booking | null;
  } | null>(null);
  const [isRangeConfirmed, setIsRangeConfirmed] = useState(true);

  const openPrintPreview = (config: {
    elementId?: string;
    title: string;
    documentType: 'Invoice' | 'Receipt' | 'Report';
    invoiceNum?: string;
    guestName?: string;
    roomNumber?: string;
    checkInDate?: string;
    checkOutDate?: string;
    numberOfNights?: number;
    totalPrice?: number;
    paymentStatus?: string;
    bookingObj?: Booking | null;
  }) => {
    setPrintPreviewConfig(config);
    setIsRangeConfirmed(true);
    setShowPrintPreviewModal(true);
  };

  const handleDownloadReceipt = async () => {
    const element = document.getElementById('checkout-receipt-card');
    addToast('Generating PDF Receipt...', 'info', 'Please wait while the receipt is being generated.', 3000);

    if (element) {
      try {
        const canvas = await executeWithOklchSafeStyles(async () => {
          return await html2canvas(element, { 
            scale: 2, 
            useCORS: true,
            scrollX: 0,
            scrollY: 0,
            backgroundColor: isDarkMode ? '#09090b' : '#ffffff',
            onclone: sanitizeClonedDoc
          });
        });
        const imgData = canvas.toDataURL('image/png');
        const pdf = new jsPDF('p', 'mm', 'a4');
        const pdfWidth = pdf.internal.pageSize.getWidth();
        const pdfHeight = (canvas.height * pdfWidth) / canvas.width;

        pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight);
        pdf.save(`Receipt_Room_${selectedBooking?.roomNumber || 'Booking'}.pdf`);
        addToast('Download Successful', 'success', 'Downloaded PDF Receipt', 3000);
        return;
      } catch (error: any) {
        console.warn("Canvas Receipt generation failed, using fallback generator:", error);
      }
    }

    try {
      const pdf = new jsPDF();
      const b = selectedBooking;
      const start = b?.checkInDate ? new Date(b.checkInDate) : new Date();
      const end = b?.checkOutDate ? new Date(b.checkOutDate) : new Date();
      const diffDays = Math.max(1, Math.ceil(Math.abs(end.getTime() - start.getTime()) / (1000 * 3600 * 24)));

      pdf.setFontSize(20);
      pdf.text("NABSLODGE", 14, 20);
      pdf.setFontSize(14);
      pdf.text(`CHECKOUT RECEIPT - ${(b?.branch || branch).toUpperCase()} BRANCH`, 14, 28);
      pdf.setLineWidth(0.5);
      pdf.line(14, 32, 196, 32);

      pdf.setFontSize(11);
      pdf.text(`Receipt Reference: ${(b?.id || 'N/A').toUpperCase()}`, 14, 42);
      pdf.text(`Guest Name: ${b?.guestName || 'Valued Guest'}`, 14, 50);
      pdf.text(`Room Number: ${b?.roomNumber || 'N/A'}`, 14, 58);
      pdf.text(`Invoice Stay Period: ${b?.checkInDate || 'N/A'} to ${b?.checkOutDate || 'N/A'} (${diffDays} Nights)`, 14, 66);
      pdf.text(`Payment Status: ${b?.paymentStatus || 'Paid'}`, 14, 74);

      pdf.line(14, 82, 196, 82);
      pdf.setFontSize(12);
      pdf.text(`Itemization: Accommodation Room ${b?.roomNumber || 'N/A'} (${diffDays} Nights)`, 14, 92);
      pdf.text(`Total Amount Paid: GH₵ ${(b?.totalPrice || 0).toLocaleString()}`, 14, 102);

      pdf.setLineWidth(0.25);
      pdf.setDrawColor(200, 200, 200);
      pdf.line(14, 112, 196, 112);
      pdf.setFontSize(9);
      pdf.setTextColor(148, 163, 184);
      pdf.text("Web app developed by SUALAH TELLEM (0553189032)", 14, 120);

      pdf.save(`Receipt_Room_${b?.roomNumber || 'Booking'}.pdf`);
      addToast('Download Successful', 'success', 'Downloaded PDF Receipt', 3000);
    } catch (fallbackErr) {
      console.error("PDF Receipt fallback failed:", fallbackErr);
      addToast('Download Failed', 'error', 'Could not generate PDF.');
    }
  };

  const handleDownloadInvoicePDF = async () => {
    const element = document.getElementById('print-invoice-sheet');
    addToast('Generating PDF Invoice...', 'info', 'Please wait while the invoice is being generated.', 3000);

    if (element) {
      try {
        const canvas = await executeWithOklchSafeStyles(async () => {
          return await html2canvas(element, { 
            scale: 2, 
            useCORS: true,
            scrollX: 0,
            scrollY: 0,
            backgroundColor: isDarkMode ? '#18181b' : '#ffffff',
            onclone: sanitizeClonedDoc
          });
        });
        const imgData = canvas.toDataURL('image/png');
        const pdf = new jsPDF('p', 'mm', 'a4');
        const pdfWidth = pdf.internal.pageSize.getWidth();
        const pdfHeight = (canvas.height * pdfWidth) / canvas.width;

        pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight);
        pdf.save(`Invoice_${invoiceBooking?.id?.replace('book_', '').toUpperCase() || 'Booking'}.pdf`);
        addToast('Download Successful', 'success', 'Downloaded PDF Invoice', 3000);
        return;
      } catch (error: any) {
        console.warn("Canvas PDF generation failed, using fallback generator:", error);
      }
    }

    try {
      const pdf = new jsPDF();
      const b = invoiceBooking;
      const start = b?.checkInDate ? new Date(b.checkInDate) : new Date();
      const end = b?.checkOutDate ? new Date(b.checkOutDate) : new Date();
      const diffTime = Math.max(0, end.getTime() - start.getTime());
      const nights = Math.max(1, Math.ceil(diffTime / (1000 * 60 * 60 * 24)));
      const total = b?.totalPrice || 0;
      const nightlyRate = total / nights;

      pdf.setFontSize(20);
      pdf.text("NABSLODGE", 14, 20);
      pdf.setFontSize(14);
      pdf.text(`OFFICIAL INVOICE - ${(b?.branch || branch).toUpperCase()} BRANCH`, 14, 28);
      pdf.setLineWidth(0.5);
      pdf.line(14, 32, 196, 32);

      pdf.setFontSize(11);
      pdf.text(`Invoice Ref: INV-${(b?.id || 'N/A').replace('book_', '').toUpperCase()}`, 14, 42);
      pdf.text(`Guest Name: ${b?.guestName || 'Valued Guest'}`, 14, 50);
      pdf.text(`Contact: ${b?.guestContact || b?.guestPhone || 'N/A'}`, 14, 58);
      pdf.text(`Processed By: ${b?.receptionistName || 'Staff'} (ID: ${b?.receptionistId || 'N/A'})`, 14, 66);
      
      pdf.text(`Invoice Stay Period: ${b?.checkInDate || 'N/A'} to ${b?.checkOutDate || 'N/A'} (${nights} Nights)`, 14, 76);
      pdf.text(`Payment Method: ${b?.paymentMethod || 'Cash / Mobile Money'}`, 14, 84);
      pdf.text(`Payment Status: ${b?.paymentStatus || 'Paid'}`, 14, 92);

      pdf.line(14, 98, 196, 98);
      pdf.setFontSize(12);
      pdf.text("BILLING ITEMIZATION:", 14, 108);
      pdf.setFontSize(10);
      pdf.text(`Item: Room ${b?.roomNumber || 'N/A'} (${b?.roomType || 'Standard Room'})`, 14, 116);
      pdf.text(`Duration: ${nights} Nights @ GH₵ ${nightlyRate.toFixed(2)} / night`, 14, 122);
      pdf.text(`Note: ALL CHARGES ARE FLAT AND TAX-EXEMPT`, 14, 128);
      
      pdf.line(14, 140, 196, 140);
      pdf.setFontSize(14);
      pdf.text(`TOTAL AMOUNT DUE: GH₵ ${total.toLocaleString()}`, 14, 150);

      pdf.setLineWidth(0.25);
      pdf.setDrawColor(200, 200, 200);
      pdf.line(14, 158, 196, 158);
      pdf.setFontSize(9);
      pdf.setTextColor(148, 163, 184);
      pdf.text("Web app developed by SUALAH TELLEM (0553189032)", 14, 165);

      pdf.save(`Invoice_${b?.id || 'Booking'}.pdf`);
      addToast('Download Successful', 'success', 'Downloaded PDF Invoice', 3000);
    } catch (fallbackError) {
      console.error("PDF Invoice fallback failed:", fallbackError);
      addToast('Download Failed', 'error', 'Could not generate PDF.');
    }
  };

  const [isFabOpen, setIsFabOpen] = useState(false);
  const [showQuickCheckInModal, setShowQuickCheckInModal] = useState(false);
  const [showMaintenanceModal, setShowMaintenanceModal] = useState(false);

  // Guest Profile Quick-View Modal
  const [showGuestModal, setShowGuestModal] = useState(false);
  const [selectedGuestName, setSelectedGuestName] = useState('');

  // Sign out confirmation
  const [showSignOutModal, setShowSignOutModal] = useState(false);

  // Reactive 60-second polling hook to update current timestamp for check-out warning states
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const interval = setInterval(() => {
      setTick(prev => prev + 1);
    }, 60000);
    return () => clearInterval(interval);
  }, []);

  // Real-time synchronization is active; refreshData is now a no-op
  const refreshData = () => {
    // Handled in real-time by onSnapshot listeners
  };

  useEffect(() => {
    // 1. Rooms branch-specific active listener
    const qRooms = query(collection(db, 'rooms'), where('branch', '==', branch));
    const unsubscribeRooms = onSnapshot(qRooms, (snapshot) => {
      const branchRooms: Room[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        branchRooms.push({
          id: docSnap.id,
          roomNumber: data.roomNumber || '',
          roomType: data.roomType || '',
          price: Number(data.price) || 0,
          status: data.status as RoomStatus || 'Available',
          branch: data.branch as Branch || 'Annex',
          amenities: Array.isArray(data.amenities) ? data.amenities : [],
          description: data.description || '',
          maxGuests: Number(data.maxGuests) || 2
        });
      });
      branchRooms.sort((a, b) => a.roomNumber.localeCompare(b.roomNumber, undefined, { numeric: true }));
      setRooms(branchRooms);
    }, (error) => {
      console.error("Rooms snapshot error:", error);
      alert(`CRITICAL FIRESTORE ERROR: Failed to stream live Rooms.\n\nUID: ${currentUser.id}\nBranch: ${branch}\nDetails: ${error.message}`);
    });

    // 2. Bookings branch-specific active listener
    const qBookings = query(collection(db, 'bookings'), where('branch', '==', branch));
    const unsubscribeBookings = onSnapshot(qBookings, (snapshot) => {
      const branchBookings: Booking[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        branchBookings.push({
          id: docSnap.id,
          roomId: data.roomId || '',
          roomNumber: data.roomNumber || '',
          branch: data.branch as Branch || 'Annex',
          guestName: data.guestName || '',
          guestContact: data.guestContact || '',
          checkInDate: data.checkInDate || '',
          checkOutDate: data.checkOutDate || '',
          status: data.status as BookingStatus || 'CheckedIn',
          totalPrice: Number(data.totalPrice) || 0,
          paymentStatus: data.paymentStatus as PaymentStatus || 'Paid',
          receptionistId: data.receptionistId || '',
          receptionistName: data.receptionistName || '',
          createdAt: data.createdAt || '',
          actualCheckOutDate: data.actualCheckOutDate || undefined,
          amountPaid: data.amountPaid !== undefined ? Number(data.amountPaid) : undefined,
          deposit: data.deposit !== undefined ? Number(data.deposit) : undefined,
          amountReceived: data.amountReceived !== undefined ? Number(data.amountReceived) : undefined,
          guestEmail: data.guestEmail || undefined
        });
      });
      branchBookings.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      setBookings(branchBookings);
    }, (error) => {
      console.error("Bookings snapshot error:", error);
      alert(`CRITICAL FIRESTORE ERROR: Failed to stream live Bookings.\n\nUID: ${currentUser.id}\nBranch: ${branch}\nDetails: ${error.message}`);
    });

    // 3. Audit Logs branch-specific active listener
    const qLogs = query(collection(db, 'auditLogs'), where('branch', '==', branch));
    const unsubscribeLogs = onSnapshot(qLogs, (snapshot) => {
      const branchLogs: AuditLog[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        branchLogs.push({
          id: docSnap.id,
          timestamp: data.timestamp || '',
          userId: data.userId || '',
          userName: data.userName || '',
          userRole: data.userRole as Role || 'Receptionist',
          branch: data.branch || 'Global',
          action: data.action || '',
          details: data.details || ''
        });
      });
      branchLogs.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
      setLogs(branchLogs);
    }, (error) => {
      console.error("Logs snapshot error:", error);
      alert(`CRITICAL FIRESTORE ERROR: Failed to stream live Audit Logs.\n\nUID: ${currentUser.id}\nBranch: ${branch}\nDetails: ${error.message}`);
    });

    // 4. Global operation settings real-time listener
    const settingsDocRef = doc(db, 'settings', 'global');
    const unsubscribeSettings = onSnapshot(settingsDocRef, (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        if (data.checkInTime) {
          localStorage.setItem('globalCheckInTime', data.checkInTime);
        }
        if (data.checkOutTime) {
          localStorage.setItem('globalCheckOutTime', data.checkOutTime);
        }
        if (data.lateCheckOutFee !== undefined) {
          setLateCheckOutFee(Number(data.lateCheckOutFee));
        }
        window.dispatchEvent(new Event('globalSettingsUpdated'));
      }
    }, (error) => {
      console.log("Unable to stream global settings in ReceptionistDashboard:", error);
    });

    // 5. Activity Catalog real-time listener
    const unsubscribeCatalog = onSnapshot(collection(db, 'ActivityCatalog'), (snapshot) => {
      const fetchedCatalog: any[] = [];
      snapshot.forEach((docSnap) => {
        fetchedCatalog.push({
          id: docSnap.id,
          ...docSnap.data()
        });
      });
      setActivityCatalog(fetchedCatalog);
    }, (error) => {
      console.error("Activity Catalog stream failed:", error);
    });

    const handleSettingsChange = () => {
      const formatDateTimeLocal = (date: Date, hours: number, minutes: number = 0) => {
        const d = new Date(date);
        d.setHours(hours, minutes, 0, 0);
        const tzOffset = d.getTimezoneOffset() * 60000;
        return new Date(d.getTime() - tzOffset).toISOString().slice(0, 16);
      };
      const today = new Date();
      const tomorrow = new Date();
      tomorrow.setDate(today.getDate() + 1);
      const savedCheckInTime = localStorage.getItem('globalCheckInTime') || '14:00';
      const savedCheckOutTime = localStorage.getItem('globalCheckOutTime') || '12:00';
      setGlobalCheckInTime(savedCheckInTime);
      setGlobalCheckOutTime(savedCheckOutTime);
      const [inHour, inMinute] = savedCheckInTime.split(':').map(Number);
      const [outHour, outMinute] = savedCheckOutTime.split(':').map(Number);
      
      setResCheckIn(formatDateTimeLocal(today, inHour, inMinute));
      setResCheckOut(formatDateTimeLocal(tomorrow, outHour, outMinute));
    };

    window.addEventListener('storage', handleSettingsChange);
    window.addEventListener('globalSettingsUpdated', handleSettingsChange);
    
    // Set initial date-time values
    handleSettingsChange();

    return () => {
      unsubscribeRooms();
      unsubscribeBookings();
      unsubscribeLogs();
      unsubscribeSettings();
      unsubscribeCatalog();
      window.removeEventListener('storage', handleSettingsChange);
      window.removeEventListener('globalSettingsUpdated', handleSettingsChange);
    };
  }, [currentUser, branch]);

  const handleInlineReservationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setResError('');

    if (!resRoomId) {
      setResError('Please select a room.');
      return;
    }

    const room = rooms.find(r => r.id === resRoomId);
    if (!room) {
      setResError('Selected room is invalid.');
      return;
    }

    const cleanedPhone = resGuestContact.replace(/\D/g, '');
    if (cleanedPhone.length !== 10 || !cleanedPhone.startsWith('0')) {
      setResError('Phone number must strictly be exactly 10 digits starting with 0 (e.g., 0245556789).');
      return;
    }

    // Auto-append locked global times
    const finalInDate = `${resCheckIn.split('T')[0]}T${globalCheckInTime}`;
    const finalOutDate = `${resCheckOut.split('T')[0]}T${globalCheckOutTime}`;

    const start = new Date(finalInDate);
    const end = new Date(finalOutDate);
    if (end.getTime() <= start.getTime()) {
      setResError('Check-out date must occur after check-in date.');
      return;
    }

    const diffTime = end.getTime() - start.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    const totalPrice = room.price * diffDays;

    // Strict custom schema variables
    const isApartment = room.roomType === '2 Bedroom Apartment' || room.roomType === '3 Bedroom Apartment';
    const guestCount = 1; // default to 1 since inline/quick checkin doesn't have a guest count dropdown
    const isOccasionBooking = false; // default to false
    const totalRate = room.price;

    setIsCheckingIn(true);
    try {
      const bookingId = `book_${Math.random().toString(36).substring(2, 11)}`;
      const userAssignedBranch = currentUser.assignedBranch || currentUser.branch || branch;
      const newBooking: Booking = {
        id: bookingId,
        roomId: room.id,
        roomNumber: room.roomNumber,
        branch,
        lodgeBranch: userAssignedBranch,
        guestName: resGuestName,
        guestContact: cleanedPhone,
        checkInDate: finalInDate,
        checkOutDate: finalOutDate,
        status: 'CheckedIn',
        totalPrice,
        paymentStatus: resPayment,
        deposit: resPayment === 'Partial' ? totalPrice * 0.5 : (resPayment === 'Paid' ? totalPrice : 0),
        isOccasion: isOccasionBooking,
        guestCount,
        receptionistId: auth.currentUser?.uid || currentUser.id,
        receptionistName: currentUser.name,
        createdAt: getFormattedDateTime(),
        dateCreated: serverTimestamp(),
        totalRate,
        isOccasionBooking,
        roomType: room.roomType,
        occasionMaxGuests: room.occasionBookingMaxGuests || 8,
        occasionPrice: room.occasionBookingPrice || 1000,
        normalMaxGuests: room.normalBookingMaxGuests || 4,
        normalPrice: room.normalBookingPrice || 600
      };

      // 1. Save booking to Firestore
      await setDoc(doc(db, 'bookings', bookingId), newBooking);

      // Log to RoomRevenue
      const depositVal = resPayment === 'Partial' ? totalPrice * 0.5 : (resPayment === 'Paid' ? totalPrice : 0);
      await logRoomRevenue({
        bookingId: bookingId,
        roomNumber: room.roomNumber,
        roomType: room.roomType,
        branch: branch,
        guestName: resGuestName,
        amount: resPayment === 'Paid' ? totalPrice : depositVal,
        receptionistId: currentUser.id,
        receptionistName: currentUser.name,
        revenueType: resPayment === 'Paid' ? 'Allocation' : 'Deposit'
      });

      // 2. Update room status to Occupied in Firestore
      await setDoc(doc(db, 'rooms', room.id), {
        status: 'Occupied'
      }, { merge: true });

      // 3. Add audit log to Firestore
      const logId = `log_${Math.random().toString(36).substring(2, 11)}`;
      await setDoc(doc(db, 'auditLogs', logId), {
        timestamp: getFormattedDateTime(),
        userId: currentUser.id,
        userName: currentUser.name,
        userRole: 'Receptionist',
        branch,
        action: 'Check-in Guest (Desk)',
        details: `Room: ${room.roomNumber}, Nights: ${diffDays}, Price: GH₵${totalPrice.toFixed(2)}, Payment: ${resPayment}`
      });

      addToast(
        'Booking Confirmed Successfully!',
        'success',
        `Room ${room.roomNumber} has been booked for ${resGuestName}. Invoice: GH₵${totalPrice.toFixed(2)} (${resPayment}).`,
        6000
      );

      setResGuestName('');
      setResGuestContact('');
      setResRoomId('');

      const formatDateTimeLocal = (date: Date, hours: number, minutes: number = 0) => {
        const d = new Date(date);
        d.setHours(hours, minutes, 0, 0);
        const tzOffset = d.getTimezoneOffset() * 60000;
        return new Date(d.getTime() - tzOffset).toISOString().slice(0, 16);
      };
      const today = new Date();
      const tomorrow = new Date();
      tomorrow.setDate(today.getDate() + 1);
      const savedCheckInTime = localStorage.getItem('globalCheckInTime') || '14:00';
      const savedCheckOutTime = localStorage.getItem('globalCheckOutTime') || '12:00';
      const [inHour, inMinute] = savedCheckInTime.split(':').map(Number);
      const [outHour, outMinute] = savedCheckOutTime.split(':').map(Number);
      
      setResCheckIn(formatDateTimeLocal(today, inHour, inMinute));
      setResCheckOut(formatDateTimeLocal(tomorrow, outHour, outMinute));
      
      refreshData();
      setActiveTab('rooms');
    } catch (firestoreErr: any) {
      console.error("Firestore booking creation failed:", firestoreErr);
      setResError("Database Error: " + firestoreErr.message);
    } finally {
      setIsCheckingIn(false);
    }
  };

  // Handle open booking modal
  const handleOpenBooking = (room: Room) => {
    setSelectedRoom(room);
    setGuestName('');
    setGuestContact('');
    
    // Default dates: Today and Tomorrow with hours
    const today = new Date();
    const tomorrow = new Date();
    tomorrow.setDate(today.getDate() + 1);

    const savedCheckInTime = localStorage.getItem('globalCheckInTime') || '14:00';
    const savedCheckOutTime = localStorage.getItem('globalCheckOutTime') || '12:00';
    const [inHour, inMinute] = savedCheckInTime.split(':').map(Number);
    const [outHour, outMinute] = savedCheckOutTime.split(':').map(Number);

    const formatDateTimeLocal = (date: Date, hours: number, minutes: number = 0) => {
      const d = new Date(date);
      d.setHours(hours, minutes, 0, 0);
      const tzOffset = d.getTimezoneOffset() * 60000;
      return new Date(d.getTime() - tzOffset).toISOString().slice(0, 16);
    };

    setCheckInDate(formatDateTimeLocal(today, inHour, inMinute));
    setCheckOutDate(formatDateTimeLocal(tomorrow, outHour, outMinute));
    setPaymentStatus('Paid');
    setBookingIsOccasion(false);
    setBookingGuestCount('1');
    setBookingError('');
    setShowBookingModal(true);
  };

  // Helper to log room revenue transactions under strict structural compliance
  const logRoomRevenue = async (data: {
    bookingId: string;
    roomNumber: string;
    roomType: string;
    branch: string;
    guestName: string;
    amount: number;
    receptionistId: string;
    receptionistName: string;
    revenueType: 'Allocation' | 'Deposit' | 'CheckInBalance' | 'ExtensionFee' | 'CheckoutBalance';
    revenueSubType?: string;
  }) => {
    try {
      const revId = `rev_${Math.random().toString(36).substring(2, 11)}`;
      const userAssignedBranch = currentUser.assignedBranch || currentUser.branch || branch;
      await setDoc(doc(db, 'RoomRevenue', revId), {
        id: revId,
        bookingId: data.bookingId,
        roomNumber: data.roomNumber,
        roomType: data.roomType,
        branch: data.branch,
        lodgeBranch: userAssignedBranch,
        guestName: data.guestName,
        amount: Number(data.amount) || 0,
        receptionistId: auth.currentUser?.uid || currentUser.id || data.receptionistId,
        receptionistName: data.receptionistName,
        revenueType: data.revenueType,
        revenueSubType: data.revenueSubType || '',
        timestamp: getFormattedDateTime(),
        dateCreated: serverTimestamp()
      });
    } catch (err: any) {
      console.error("Failed to write to RoomRevenue:", err);
      window.alert("Database Error: " + err.message);
    }
  };

  // Submit Booking Form
  const handleCreateBookingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isCheckingIn) return;
    setBookingError('');

    if (!selectedRoom) {
      window.alert("Validation Error: Room Selection is missing. Please select a valid room.");
      return;
    }

    if (!guestName.trim()) {
      window.alert("Validation Error: Guest Name is missing.");
      return;
    }
    if (!guestContact.trim()) {
      window.alert("Validation Error: Guest Contact is missing.");
      return;
    }
    if (!checkInDate) {
      window.alert("Validation Error: Check-In Date is missing.");
      return;
    }
    if (!checkOutDate) {
      window.alert("Validation Error: Check-Out Date is missing.");
      return;
    }

    const cleanedPhone = guestContact.replace(/\D/g, '');
    if (cleanedPhone.length !== 10 || !cleanedPhone.startsWith('0')) {
      window.alert("Validation Error: Phone number must strictly be exactly 10 digits starting with 0.");
      setBookingError('Phone number must strictly be exactly 10 digits starting with 0 (e.g., 0245556789).');
      return;
    }

    // Auto-append locked global times
    const finalInDate = `${checkInDate.split('T')[0]}T${globalCheckInTime}`;
    const finalOutDate = `${checkOutDate.split('T')[0]}T${globalCheckOutTime}`;

    const start = new Date(finalInDate);
    const end = new Date(finalOutDate);
    if (end.getTime() <= start.getTime()) {
      window.alert("Validation Error: Check-out date must occur after the check-in date.");
      setBookingError('Check-out date must occur after the check-in date.');
      return;
    }

    setIsCheckingIn(true);
    try {
      const diffTime = end.getTime() - start.getTime();
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      
      let baseRate = selectedRoom.price;
      if (selectedRoom.roomType === '2 Bedroom Apartment' || selectedRoom.roomType === '3 Bedroom Apartment') {
        baseRate = bookingIsOccasion 
          ? (selectedRoom.occasionBookingPrice || 1000) 
          : (selectedRoom.normalBookingPrice || 600);
      }
      const totalPrice = baseRate * diffDays;

      // Strict custom schema and form variable alignment check
      const isApartment = selectedRoom.roomType === '2 Bedroom Apartment' || selectedRoom.roomType === '3 Bedroom Apartment';
      const isOccasionBooking = bookingIsOccasion;
      const guestCount = parseInt(bookingGuestCount);
      const occasionMaxGuests = selectedRoom.occasionBookingMaxGuests || 8;
      const normalMaxGuests = selectedRoom.normalBookingMaxGuests || 4;
      const occasionPrice = selectedRoom.occasionBookingPrice || 1000;
      const normalPrice = selectedRoom.normalBookingPrice || 600;
      const totalRate = baseRate;

      if (isApartment) {
        if (isOccasionBooking) {
          if (!guestCount) {
            window.alert("Validation Error: Guest count must be specified for Apartment booking.");
            setIsCheckingIn(false);
            return;
          }
          if (guestCount > occasionMaxGuests) {
            window.alert(`Validation Error: Guest count (${guestCount}) exceeds occasion max guests limit (${occasionMaxGuests}).`);
            setIsCheckingIn(false);
            return;
          }
          if (totalRate !== occasionPrice) {
            window.alert(`Validation Error: Total rate (GH₵${totalRate}) must match occasion price (GH₵${occasionPrice}).`);
            setIsCheckingIn(false);
            return;
          }
        } else {
          if (!guestCount) {
            window.alert("Validation Error: Guest count must be specified for Apartment booking.");
            setIsCheckingIn(false);
            return;
          }
          if (guestCount > normalMaxGuests) {
            window.alert(`Validation Error: Guest count (${guestCount}) exceeds normal max guests limit (${normalMaxGuests}).`);
            setIsCheckingIn(false);
            return;
          }
          if (totalRate !== normalPrice) {
            window.alert(`Validation Error: Total rate (GH₵${totalRate}) must match normal price (GH₵${normalPrice}).`);
            setIsCheckingIn(false);
            return;
          }
        }
      }
      
      const depositVal = paymentStatus === 'Partial' ? totalPrice * 0.5 : (paymentStatus === 'Paid' ? totalPrice : 0);

      const bookingId = `book_${Math.random().toString(36).substring(2, 11)}`;
      const userAssignedBranch = currentUser.assignedBranch || currentUser.branch || branch;

      const newBooking: Booking = {
        id: bookingId,
        roomId: selectedRoom.id,
        roomNumber: selectedRoom.roomNumber,
        branch,
        lodgeBranch: userAssignedBranch,
        guestName,
        guestContact: cleanedPhone,
        checkInDate: finalInDate,
        checkOutDate: finalOutDate,
        status: 'CheckedIn',
        totalPrice,
        paymentStatus,
        deposit: depositVal,
        isOccasion: bookingIsOccasion,
        guestCount,
        receptionistId: auth.currentUser?.uid || currentUser.id,
        receptionistName: currentUser.name,
        createdAt: getFormattedDateTime(),
        dateCreated: serverTimestamp(),
        totalRate: Number(totalRate),
        isOccasionBooking: bookingIsOccasion,
        roomType: selectedRoom.roomType,
        occasionMaxGuests,
        occasionPrice,
        normalMaxGuests,
        normalPrice
      };

      // 1. Save booking to Firestore
      await setDoc(doc(db, 'bookings', bookingId), newBooking);

      // Log to RoomRevenue
      await logRoomRevenue({
        bookingId: bookingId,
        roomNumber: selectedRoom.roomNumber,
        roomType: selectedRoom.roomType,
        branch: branch,
        guestName: guestName,
        amount: paymentStatus === 'Paid' ? totalPrice : depositVal,
        receptionistId: currentUser.id,
        receptionistName: currentUser.name,
        revenueType: paymentStatus === 'Paid' ? 'Allocation' : 'Deposit'
      });

      // Trigger the automated state modal displaying the completed invoice summary
      setInvoiceBooking(newBooking);
      setInvoiceType('CheckIn');
      setShowPrintInvoiceModal(true);

      // 2. Set room status to Occupied in Firestore
      await setDoc(doc(db, 'rooms', selectedRoom.id), {
        status: 'Occupied'
      }, { merge: true });

      // 3. Add audit log to Firestore
      const logId = `log_${Math.random().toString(36).substring(2, 11)}`;
      await setDoc(doc(db, 'auditLogs', logId), {
        timestamp: getFormattedDateTime(),
        userId: currentUser.id,
        userName: currentUser.name,
        userRole: 'Receptionist',
        branch,
        action: 'Check-In Guest',
        details: `Registered guest "${guestName}" (${guestContact}) in Room ${selectedRoom.roomNumber} for ${diffDays} nights. Status: Occupied.`
      });

      setShowBookingModal(false);
      addToast(
        'Booking Confirmed Successfully!',
        'success',
        `Room ${selectedRoom.roomNumber} has been booked for ${guestName}. Invoice: GH₵${totalPrice.toFixed(2)} (${paymentStatus}).`,
        6000
      );
    } catch (firestoreErr: any) {
      console.error("Firestore booking creation failed:", firestoreErr);
      alert(`CRITICAL FIRESTORE ERROR: Failed to create booking.\n\nError details: ${firestoreErr.message}`);
    } finally {
      setIsCheckingIn(false);
    }
  };

  // Real-time date conflict checking
  const checkSchedulingConflict = (roomId: string, checkIn: string, checkOut: string, ignoreBookingId?: string) => {
    if (!roomId || !checkIn || !checkOut) return false;
    const reqStart = new Date(checkIn).getTime();
    const reqEnd = new Date(checkOut).getTime();
    if (isNaN(reqStart) || isNaN(reqEnd) || reqEnd <= reqStart) return false;

    return bookings.some(b => {
      if (b.id === ignoreBookingId) return false;
      if (b.roomId !== roomId) return false;
      if (b.status === 'Cancelled' || b.status === 'No Show' || b.status === 'Completed' || b.status === 'CheckedOut') return false;
      
      const existStart = new Date(b.checkInDate).getTime();
      const existEnd = new Date(b.checkOutDate).getTime();
      
      return (reqStart < existEnd) && (reqEnd > existStart);
    });
  };

  // Get mapped blocked dates for a specific room to support custom date picker highlights
  const getBlockedDatesForRoom = (roomId: string) => {
    const blocked: { [dateStr: string]: { guestName: string; bookingId: string } } = {};
    if (!roomId) return blocked;

    const activeBookings = bookings.filter(b => 
      b.roomId === roomId && 
      b.status !== 'Cancelled' && 
      b.status !== 'No Show' && 
      b.status !== 'Completed' && 
      b.status !== 'CheckedOut'
    );

    activeBookings.forEach(b => {
      const start = new Date(b.checkInDate.split('T')[0]);
      const end = new Date(b.checkOutDate.split('T')[0]);
      if (isNaN(start.getTime()) || isNaN(end.getTime())) return;

      const current = new Date(start);
      while (current < end) {
        const yr = current.getFullYear();
        const mo = String(current.getMonth() + 1).padStart(2, '0');
        const dy = String(current.getDate()).padStart(2, '0');
        const dateStr = `${yr}-${mo}-${dy}`;
        blocked[dateStr] = { guestName: b.guestName, bookingId: b.id };
        current.setDate(current.getDate() + 1);
      }
    });

    return blocked;
  };

  // Submit Future Stay Booking
  const handleBookFutureStaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isProcessingAction) return;
    setFutureStayError('');

    if (!futureRoomId) {
      window.alert("Validation Error: Room Selection is missing. Please select a valid room.");
      return;
    }
    if (!futureGuestName.trim()) {
      window.alert("Validation Error: Guest Name is missing.");
      return;
    }
    if (!futureGuestPhone.trim()) {
      window.alert("Validation Error: Guest Phone/Contact is missing.");
      return;
    }
    if (!futureCheckIn) {
      window.alert("Validation Error: Check-In Date is missing.");
      return;
    }
    if (!futureCheckOut) {
      window.alert("Validation Error: Check-Out Date is missing.");
      return;
    }

    const room = rooms.find(r => r.id === futureRoomId);
    if (!room) {
      window.alert("Validation Error: Selected room is invalid.");
      setFutureStayError('Selected room is invalid.');
      return;
    }

    const cleanedPhone = futureGuestPhone.replace(/\D/g, '');
    if (cleanedPhone.length !== 10 || !cleanedPhone.startsWith('0')) {
      window.alert("Validation Error: Phone number must strictly be exactly 10 digits starting with 0.");
      setFutureStayError('Phone number must strictly be exactly 10 digits starting with 0.');
      return;
    }

    const finalInDate = `${futureCheckIn.split('T')[0]}T${globalCheckInTime}`;
    const finalOutDate = `${futureCheckOut.split('T')[0]}T${globalCheckOutTime}`;

    const start = new Date(finalInDate);
    const end = new Date(finalOutDate);
    if (end.getTime() <= start.getTime()) {
      window.alert("Validation Error: Check-out date must occur after check-in date.");
      setFutureStayError('Check-out date must occur after check-in date.');
      return;
    }

    // Check for date conflicts
    const conflict = checkSchedulingConflict(room.id, finalInDate, finalOutDate);
    if (conflict) {
      window.alert("Validation Error: Room conflict detected! This room number is already locked for these dates on the schedule.");
      setFutureStayError('❌ Room conflict detected! This room number is already locked for these dates on the schedule.');
      return;
    }

    const diffTime = end.getTime() - start.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    
    let baseRate = room.price;
    if (room.roomType === '2 Bedroom Apartment' || room.roomType === '3 Bedroom Apartment') {
      baseRate = futureIsOccasion 
        ? (room.occasionBookingPrice || 1000) 
        : (room.normalBookingPrice || 600);
    }
    const totalPrice = baseRate * diffDays;
    const minDeposit = totalPrice * 0.5;

    // Strict custom schema and form variable alignment check
    const isApartment = room.roomType === '2 Bedroom Apartment' || room.roomType === '3 Bedroom Apartment';
    const isOccasionBooking = futureIsOccasion;
    const guestCount = parseInt(futureGuestCount);
    const occasionMaxGuests = room.occasionBookingMaxGuests || 8;
    const normalMaxGuests = room.normalBookingMaxGuests || 4;
    const occasionPrice = room.occasionBookingPrice || 1000;
    const normalPrice = room.normalBookingPrice || 600;
    const totalRate = baseRate;

    if (isApartment) {
      if (isOccasionBooking) {
        if (!guestCount) {
          window.alert("Validation Error: Guest count must be specified for Apartment booking.");
          return;
        }
        if (guestCount > occasionMaxGuests) {
          window.alert(`Validation Error: Guest count (${guestCount}) exceeds occasion max guests limit (${occasionMaxGuests}).`);
          return;
        }
        if (totalRate !== occasionPrice) {
          window.alert(`Validation Error: Total rate (GH₵${totalRate}) must match occasion price (GH₵${occasionPrice}).`);
          return;
        }
      } else {
        if (!guestCount) {
          window.alert("Validation Error: Guest count must be specified for Apartment booking.");
          return;
        }
        if (guestCount > normalMaxGuests) {
          window.alert(`Validation Error: Guest count (${guestCount}) exceeds normal max guests limit (${normalMaxGuests}).`);
          return;
        }
        if (totalRate !== normalPrice) {
          window.alert(`Validation Error: Total rate (GH₵${totalRate}) must match normal price (GH₵${normalPrice}).`);
          return;
        }
      }
    }

    if (futureAmountPaid < minDeposit) {
      window.alert(`Validation Error: Minimum 50% deposit (GH₵${minDeposit.toFixed(2)}) is required to lock a future reservation.`);
      setFutureStayError(`❌ Minimum 50% deposit (GH₵${minDeposit.toFixed(2)}) is required to lock a future reservation.`);
      return;
    }

    setIsProcessingAction(true);
    try {
      const bookingId = `book_${Math.random().toString(36).substring(2, 11)}`;
      const actualPaymentStatus: PaymentStatus = futureAmountPaid >= totalPrice 
        ? 'Paid' 
        : 'Partially Paid (50% Deposit)';

      const userAssignedBranch = currentUser.assignedBranch || currentUser.branch || branch;

      const newBooking: Booking = {
        id: bookingId,
        roomId: room.id,
        roomNumber: room.roomNumber,
        branch,
        lodgeBranch: userAssignedBranch,
        guestName: futureGuestName,
        guestContact: cleanedPhone,
        checkInDate: finalInDate,
        checkOutDate: finalOutDate,
        status: 'Confirmed', // Confirmed future stay
        totalPrice,
        paymentStatus: actualPaymentStatus,
        deposit: futureAmountPaid,
        isOccasion: futureIsOccasion,
        guestCount,
        receptionistId: auth.currentUser?.uid || currentUser.id,
        receptionistName: currentUser.name,
        createdAt: getFormattedDateTime(),
        dateCreated: serverTimestamp(),
        totalRate: Number(totalRate),
        isOccasionBooking: futureIsOccasion,
        roomType: room.roomType,
        occasionMaxGuests,
        occasionPrice,
        normalMaxGuests,
        normalPrice
      };

      // Add custom email attribute safely
      if (futureGuestEmail.trim()) {
        (newBooking as any).guestEmail = futureGuestEmail.trim();
      }
      // Store amountPaid attribute
      (newBooking as any).amountPaid = futureAmountPaid;

      // 1. Save booking
      await setDoc(doc(db, 'bookings', bookingId), newBooking);

      // Log deposit to RoomRevenue if there is any deposit paid
      if (futureAmountPaid > 0) {
        await logRoomRevenue({
          bookingId: bookingId,
          roomNumber: room.roomNumber,
          roomType: room.roomType,
          branch: branch,
          guestName: futureGuestName,
          amount: futureAmountPaid,
          receptionistId: currentUser.id,
          receptionistName: currentUser.name,
          revenueType: 'Deposit'
        });
      }

      // 2. Add audit log
      const logId = `log_${Math.random().toString(36).substring(2, 11)}`;
      await setDoc(doc(db, 'auditLogs', logId), {
        timestamp: getFormattedDateTime(),
        userId: currentUser.id,
        userName: currentUser.name,
        userRole: 'Receptionist',
        branch,
        action: 'Book Future Stay',
        details: `Created future reservation for "${futureGuestName}" in Room ${room.roomNumber} from ${finalInDate} to ${finalOutDate}. Deposit Paid: GH₵${futureAmountPaid.toFixed(2)}.`
      });

      setShowFutureStayModal(false);
      
      // Reset fields
      setFutureGuestName('');
      setFutureGuestPhone('');
      setFutureGuestEmail('');
      setFutureRoomId('');
      setFutureAmountPaid(0);

      addToast(
        'Future Stay Booked!',
        'success',
        `Reservation confirmed for ${futureGuestName} in Room ${room.roomNumber}.`,
        5000
      );
    } catch (err: any) {
      console.error("Failed to book future stay:", err);
      window.alert("Database Error: " + err.message);
    } finally {
      setIsProcessingAction(false);
    }
  };

  // Mark Guest as No Show and Release Room
  const handleMarkNoShow = async (booking: Booking) => {
    if (isProcessingAction) return;
    setIsProcessingAction(true);
    try {
      const nowStr = getFormattedDateTime();
      
      const userAssignedBranch = currentUser.assignedBranch || currentUser.branch || branch;
      
      // 1. Update Booking status to 'No Show' in Firestore
      await setDoc(doc(db, 'bookings', booking.id), {
        status: 'No Show',
        lodgeBranch: userAssignedBranch,
        roomId: booking.roomId,
        roomType: booking.roomType || '',
        guestCount: Number(booking.guestCount) || 1,
        totalRate: Number(booking.totalRate || booking.totalPrice) || 0,
        isOccasionBooking: booking.isOccasionBooking ?? booking.isOccasion ?? false,
        dateCreated: serverTimestamp()
      }, { merge: true });

      // 2. Add audit log
      const logId = `log_${Math.random().toString(36).substring(2, 11)}`;
      await setDoc(doc(db, 'auditLogs', logId), {
        timestamp: nowStr,
        userId: currentUser.id,
        userName: currentUser.name,
        userRole: 'Receptionist',
        branch,
        action: 'Mark No Show',
        details: `Booking #${booking.id.substring(5, 11).toUpperCase()} for guest ${booking.guestName} was marked as No Show. Non-refundable deposit of GH₵${(booking as any).amountPaid || 0} preserved.`
      });

      addToast(
        'Guest Marked as No Show',
        'info',
        `Guest ${booking.guestName} marked as No Show. Room released on calendar.`,
        5000
      );
    } catch (err: any) {
      console.error("Failed to mark No Show:", err);
      window.alert("Database Error: " + err.message);
    } finally {
      setIsProcessingAction(false);
    }
  };

  // Confirm Arrival Check-In and Collect Balance
  const handleConfirmArrivalCheckIn = async () => {
    if (!arrivalBooking) {
      window.alert("Validation Error: No arrival reservation selected.");
      return;
    }
    if (isProcessingAction) return;
    setIsProcessingAction(true);

    try {
      const nowStr = getFormattedDateTime();
      const depositPaid = Number(arrivalBooking.amountPaid ?? arrivalBooking.deposit ?? arrivalBooking.amountReceived ?? 0);
      const isPayNow = arrivalPaymentPathway === 'payNow';
      const updatedAmountPaid = isPayNow ? arrivalBooking.totalPrice : depositPaid;
      const updatedPaymentStatus = isPayNow ? 'Paid' : 'Partial';

      let singleNightRate = Number(arrivalBooking.totalRate || (arrivalBooking as any).price || 0);
      if (!singleNightRate && arrivalBooking.totalPrice) {
        const checkIn = new Date(arrivalBooking.checkInDate);
        const checkOut = new Date(arrivalBooking.checkOutDate);
        const nights = Math.ceil((checkOut.getTime() - checkIn.getTime()) / (1000 * 60 * 60 * 24)) || 1;
        singleNightRate = arrivalBooking.totalPrice / nights;
      }

      const userAssignedBranch = currentUser.assignedBranch || currentUser.branch || branch;

      // 1. Update Booking status to 'CheckedIn', amountPaid, and paymentStatus
      const updatedBooking: Booking = {
        ...arrivalBooking,
        status: 'CheckedIn',
        paymentStatus: updatedPaymentStatus
      };
      (updatedBooking as any).amountPaid = updatedAmountPaid;

      // Preserve and forward ruleset snapshot variables: 'lodgeBranch', 'roomId', 'guestCount', 'totalRate', and 'isOccasionBooking'
      await setDoc(doc(db, 'bookings', arrivalBooking.id), {
        status: 'CheckedIn',
        amountPaid: updatedAmountPaid,
        paymentStatus: updatedPaymentStatus,
        lodgeBranch: userAssignedBranch,
        roomId: arrivalBooking.roomId,
        roomType: arrivalBooking.roomType || '',
        guestCount: Number(arrivalBooking.guestCount) || 1,
        totalRate: singleNightRate,
        isOccasionBooking: arrivalBooking.isOccasionBooking ?? arrivalBooking.isOccasion ?? false,
        dateCreated: serverTimestamp()
      }, { merge: true });

      // Log check-in balance to RoomRevenue
      if (isPayNow) {
        const balanceAmt = arrivalBooking.totalPrice - depositPaid;
        if (balanceAmt > 0) {
          const rObj = rooms.find(rm => rm.id === arrivalBooking.roomId);
          await logRoomRevenue({
            bookingId: arrivalBooking.id,
            roomNumber: arrivalBooking.roomNumber,
            roomType: rObj?.roomType || 'Standard Room',
            branch: branch,
            guestName: arrivalBooking.guestName,
            amount: balanceAmt,
            receptionistId: currentUser.id,
            receptionistName: currentUser.name,
            revenueType: 'CheckInBalance'
          });
        }
      }

      // 2. Set Room status to 'Occupied' in Firestore
      await setDoc(doc(db, 'rooms', arrivalBooking.roomId), {
        status: 'Occupied'
      }, { merge: true });

      // 3. Add audit log
      const logId = `log_${Math.random().toString(36).substring(2, 11)}`;
      await setDoc(doc(db, 'auditLogs', logId), {
        timestamp: nowStr,
        userId: currentUser.id,
        userName: currentUser.name,
        userRole: 'Receptionist',
        branch,
        action: 'Arrival Check-In',
        details: isPayNow 
          ? `Confirmed guest ${arrivalBooking.guestName} has checked in. Balance of GH₵${(arrivalBooking.totalPrice - depositPaid).toFixed(2)} collected.`
          : `Confirmed guest ${arrivalBooking.guestName} checked in with Pay on Check-Out option. Remainder will be collected on checkout.`
      });

      // 4. Launch thermal print sheet for Check-In
      setInvoiceBooking(updatedBooking);
      setInvoiceType('CheckIn');
      setShowArrivalModal(false);
      setShowPrintInvoiceModal(true);

      addToast(
        'Guest Checked In Successfully!',
        'success',
        `Guest ${arrivalBooking.guestName} is now Checked In to Room ${arrivalBooking.roomNumber}.`,
        5000
      );
    } catch (err: any) {
      console.error("Arrival check-in failed:", err);
      window.alert("Database Error: " + err.message);
    } finally {
      setIsProcessingAction(false);
    }
  };

  const handleSaveWalkIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!walkInGuestName.trim()) {
      setWalkInError('Guest Name is required');
      return;
    }
    const total = Number(walkInTotalCharged);
    if (isNaN(total) || total <= 0) {
      setWalkInError('Total Charged must be a positive number');
      return;
    }
    const received = Number(walkInAmountPaid);
    if (isNaN(received) || received < 0) {
      setWalkInError('Amount Received must be a valid non-negative number');
      return;
    }

    setIsSavingWalkIn(true);
    setWalkInError('');

    try {
      const transactionId = `act_${Math.random().toString(36).substring(2, 11)}`;
      const timestamp = getFormattedDateTime();

      const userAssignedBranch = currentUser.assignedBranch || currentUser.branch || branch;

      await setDoc(doc(db, 'ActivityLedger', transactionId), {
        id: transactionId,
        guestName: walkInGuestName,
        guestPhone: walkInGuestPhone || 'N/A',
        serviceType: walkInServiceType,
        totalPrice: total,
        amountPaid: received,
        paymentStatus: walkInPaymentStatus,
        receptionistId: currentUser.id,
        receptionistName: currentUser.name,
        branch: branch,
        lodgeBranch: userAssignedBranch,
        timestamp: timestamp
      });

      // Write audit log
      const logId = `log_${Math.random().toString(36).substring(2, 11)}`;
      await setDoc(doc(db, 'auditLogs', logId), {
        timestamp: timestamp,
        userId: currentUser.id,
        userName: currentUser.name,
        userRole: 'Receptionist',
        branch: branch,
        action: 'Walk-In Activity Billing',
        details: `Walk-in guest "${walkInGuestName}" billed GH₵ ${total.toFixed(2)} for ${walkInServiceType}. Paid: GH₵ ${received.toFixed(2)} (${walkInPaymentStatus}).`
      });

      addToast(
        'Walk-In Transaction Logged',
        'success',
        `Transaction logged to Activity Revenue Ledger.`,
        4000
      );

      // Reset
      setWalkInGuestName('');
      setWalkInGuestPhone('');
      if (activityCatalog.length > 0) {
        const firstItem = activityCatalog[0];
        setWalkInServiceType(firstItem.name);
        setWalkInTotalCharged(firstItem.price.toString());
        setWalkInAmountPaid(firstItem.price.toString());
      } else {
        setWalkInServiceType('Photography Session');
        setWalkInTotalCharged('200');
        setWalkInAmountPaid('200');
      }
      setWalkInPaymentStatus('Paid');
      setShowWalkInModal(false);
    } catch (err: any) {
      console.error("Firestore walk-in logging failed:", err);
      if (err.message?.includes('permission') || err.code === 'permission-denied') {
        setWalkInError(
          'Security Permission Denied: Your account role does not have authorization to write to "ActivityLedger" in Firestore. \n\n' +
          'Troubleshooting Guide:\n' +
          '1. Ensure you are signed in as an authorized Receptionist.\n' +
          '2. Check if Firestore rules are deployed for "ActivityLedger" on the Firebase Console.\n' +
          '3. Make sure your current session is not expired. Try logging out and back in.'
        );
      } else {
        setWalkInError(`Failed to save: ${err.message}`);
      }
    } finally {
      setIsSavingWalkIn(false);
    }
  };

  // Handle invoice display for check-out
  const handleOpenInvoice = (room: Room) => {
    const activeBook = bookings.find(b => b.roomId === room.id && b.status === 'CheckedIn');
    if (activeBook) {
      setSelectedBooking(activeBook);
      setCheckoutSuccess(false);
      setShowInvoiceModal(true);
    } else {
      alert('Error: No active booking found for this room.');
    }
  };

  // Process actual check-out transaction
  const handleConfirmCheckout = async () => {
    console.log("handleConfirmCheckout called");
    console.log("auth.currentUser:", auth.currentUser);
    if (!auth.currentUser) {
        window.alert("You must be logged in to checkout.");
        return;
    }
    if (!selectedBooking) {
      window.alert("Validation Error: No booking selected for Check-Out.");
      return;
    }
    if (isCheckingOut) {
        window.alert("Checkout is already in progress.");
        return;
    }

    const currentBooking = bookings.find(b => b.id === selectedBooking.id);
    if (!currentBooking || currentBooking.status === 'CheckedOut' || currentBooking.status === 'checked_out') {
      window.alert('This room has already been checked out.');
      setShowInvoiceModal(false);
      return;
    }

    setIsCheckingOut(true);
    try {
      const checkoutDateStr = getFormattedDateTime();
      const finalTotalPrice = applyLateCheckOutFee ? (selectedBooking.totalPrice + lateCheckOutFee) : selectedBooking.totalPrice;
      const lateCheckOutFeeApplied = applyLateCheckOutFee ? lateCheckOutFee : 0;

      let singleNightRate = Number(selectedBooking.totalRate || (selectedBooking as any).price || 0);
      if (!singleNightRate && selectedBooking.totalPrice) {
        const checkIn = new Date(selectedBooking.checkInDate);
        const checkOut = new Date(selectedBooking.checkOutDate);
        const nights = Math.ceil((checkOut.getTime() - checkIn.getTime()) / (1000 * 60 * 60 * 24)) || 1;
        singleNightRate = selectedBooking.totalPrice / nights;
      }

      const userAssignedBranch = currentUser.assignedBranch || currentUser.branch || branch;

      // 1. Update Booking Status to CheckedOut and Payment to Paid in Firestore
      console.log("Attempting to write to:", 'bookings', selectedBooking.id);
      console.log("Data to write:", {
        status: 'CheckedOut',
        paymentStatus: 'Paid',
        totalPrice: finalTotalPrice,
        lateCheckOutFeeApplied,
        actualCheckOutDate: checkoutDateStr,
        lodgeBranch: userAssignedBranch,
        roomId: selectedBooking.roomId,
        roomType: selectedBooking.roomType || '',
        guestCount: Number(selectedBooking.guestCount) || 1,
        totalRate: singleNightRate,
        isOccasionBooking: selectedBooking.isOccasionBooking ?? selectedBooking.isOccasion ?? false,
        dateCreated: serverTimestamp()
      });
      await setDoc(doc(db, 'bookings', selectedBooking.id), {
        status: 'CheckedOut',
        paymentStatus: 'Paid',
        totalPrice: finalTotalPrice,
        lateCheckOutFeeApplied,
        actualCheckOutDate: checkoutDateStr,
        lodgeBranch: userAssignedBranch,
        roomId: selectedBooking.roomId,
        roomType: selectedBooking.roomType || '',
        guestCount: Number(selectedBooking.guestCount) || 1,
        totalRate: singleNightRate,
        isOccasionBooking: selectedBooking.isOccasionBooking ?? selectedBooking.isOccasion ?? false,
        dateCreated: serverTimestamp()
      }, { merge: true });
      console.log("Successfully wrote to bookings");

      // Log checkout payment components to RoomRevenue
      const rObj = rooms.find(rm => rm.id === selectedBooking.roomId);
      const depositPaid = Number(selectedBooking.amountPaid ?? selectedBooking.deposit ?? selectedBooking.amountReceived ?? 0);
      const roomBalanceDue = selectedBooking.totalPrice - depositPaid;

      if (roomBalanceDue > 0) {
        await logRoomRevenue({
          bookingId: selectedBooking.id,
          roomNumber: selectedBooking.roomNumber,
          roomType: rObj?.roomType || 'Standard Room',
          branch: branch,
          guestName: selectedBooking.guestName,
          amount: roomBalanceDue,
          receptionistId: currentUser.id,
          receptionistName: currentUser.name,
          revenueType: 'CheckoutBalance'
        });
      }

      if (lateCheckOutFeeApplied > 0) {
        await logRoomRevenue({
          bookingId: selectedBooking.id,
          roomNumber: selectedBooking.roomNumber,
          roomType: rObj?.roomType || 'Standard Room',
          branch: branch,
          guestName: selectedBooking.guestName,
          amount: lateCheckOutFeeApplied,
          receptionistId: currentUser.id,
          receptionistName: currentUser.name,
          revenueType: 'ExtensionFee',
          revenueSubType: 'EXTENSION_FEE'
        });
      }

      // Launch the final settlement invoice view showing the breakdown of the stay
      setInvoiceBooking({
        ...selectedBooking,
        status: 'CheckedOut',
        paymentStatus: 'Paid',
        totalPrice: finalTotalPrice,
        lateCheckOutFeeApplied,
        actualCheckOutDate: checkoutDateStr
      } as any);
      setInvoiceType('CheckOut');
      setShowInvoiceModal(false);
      setShowPrintInvoiceModal(true);

      // 2. Update Room Status to nextRoomStatus (e.g. Clean, Dirty, Maintenance) in Firestore
      await setDoc(doc(db, 'rooms', selectedBooking.roomId), {
        status: checkoutNextStatus
      }, { merge: true });

      // 3. Add audit log to Firestore
      const logId = `log_${Math.random().toString(36).substring(2, 11)}`;
      const feeDetails = applyLateCheckOutFee ? ` (Late checkout fee of GH₵${lateCheckOutFee} applied. New total: GH₵${finalTotalPrice})` : '';
      await setDoc(doc(db, 'auditLogs', logId), {
        timestamp: checkoutDateStr,
        userId: currentUser.id,
        userName: currentUser.name,
        userRole: 'Receptionist',
        branch,
        action: 'Check-Out Guest',
        details: `Guest ${selectedBooking.guestName} checked out of Room ${selectedBooking.roomNumber}${feeDetails}. Room set to status: ${checkoutNextStatus}.`
      });

      setCheckoutSuccess(true);
      addToast(
        'Check-Out Processed Successfully!',
        'success',
        `Guest ${selectedBooking.guestName} has successfully checked out of Room ${selectedBooking.roomNumber}. Receipt Generated.`,
        5000
      );
    } catch (firestoreErr: any) {
      console.error("Firestore checkout update failed:", firestoreErr);
      window.alert("Database Error: " + firestoreErr.message + " Code: " + firestoreErr.code);
    } finally {
      setIsCheckingOut(false);
    }
  };

  // Toggle maintenance status for a room
  const handleUpdateRoomStatus = async (room: Room, newStatus: RoomStatus) => {
    if (room.status === 'Occupied' && newStatus !== 'Occupied') {
      alert('Cannot change status of occupied room. Please complete guest check-out first.');
      return;
    }

    try {
      const oldStatus = room.status;

      // 1. Update Room Status in Firestore
      await setDoc(doc(db, 'rooms', room.id), {
        status: newStatus
      }, { merge: true });

      // 2. Add audit log to Firestore
      const logId = `log_${Math.random().toString(36).substring(2, 11)}`;
      await setDoc(doc(db, 'auditLogs', logId), {
        timestamp: getFormattedDateTime(),
        userId: currentUser.id,
        userName: currentUser.name,
        userRole: currentUser.role,
        branch,
        action: 'Update Room Status',
        details: `Room ${room.roomNumber} status changed from ${oldStatus} to ${newStatus}.`
      });

      addToast(
        'Room Status Updated',
        'info',
        `Room ${room.roomNumber} status is now "${newStatus}".`,
        4000
      );
    } catch (firestoreErr: any) {
      console.error("Firestore room status update failed:", firestoreErr);
      alert(`CRITICAL FIRESTORE ERROR: Failed to update room status.\n\nError details: ${firestoreErr.message}`);
    }
  };

  const handleToggleMaintenance = (room: Room) => {
    const newStatus: RoomStatus = room.status === 'Maintenance' ? 'Available' : 'Maintenance';
    handleUpdateRoomStatus(room, newStatus);
  };

  const handleCancelBooking = async (bookingId: string) => {
    if (confirm("Are you sure you want to cancel this booking? This will free the room immediately.")) {
      const bookingToCancel = bookings.find(b => b.id === bookingId);
      if (!bookingToCancel) {
        alert("Booking not found.");
        return;
      }

      try {
        let singleNightRate = Number(bookingToCancel.totalRate || (bookingToCancel as any).price || 0);
        if (!singleNightRate && bookingToCancel.totalPrice) {
          const checkIn = new Date(bookingToCancel.checkInDate);
          const checkOut = new Date(bookingToCancel.checkOutDate);
          const nights = Math.ceil((checkOut.getTime() - checkIn.getTime()) / (1000 * 60 * 60 * 24)) || 1;
          singleNightRate = bookingToCancel.totalPrice / nights;
        }

        const userAssignedBranch = currentUser.assignedBranch || currentUser.branch || branch;

        // 1. Update booking status to Cancelled in Firestore
        await setDoc(doc(db, 'bookings', bookingId), {
          status: 'Cancelled',
          lodgeBranch: userAssignedBranch,
          roomId: bookingToCancel.roomId,
          roomType: bookingToCancel.roomType || '',
          guestCount: Number(bookingToCancel.guestCount) || 1,
          totalRate: singleNightRate,
          isOccasionBooking: bookingToCancel.isOccasionBooking ?? bookingToCancel.isOccasion ?? false,
          dateCreated: serverTimestamp()
        }, { merge: true });

        // 2. Set Room status to Available in Firestore
        await setDoc(doc(db, 'rooms', bookingToCancel.roomId), {
          status: 'Available'
        }, { merge: true });

        // 3. Add audit log to Firestore
        const logId = `log_${Math.random().toString(36).substring(2, 11)}`;
        await setDoc(doc(db, 'auditLogs', logId), {
          timestamp: getFormattedDateTime(),
          userId: currentUser.id,
          userName: currentUser.name,
          userRole: 'Receptionist',
          branch,
          action: 'Cancel Booking',
          details: `Cancelled booking for guest ${bookingToCancel.guestName} in Room ${bookingToCancel.roomNumber}. Room freed (Available).`
        });

        addToast(
          'Booking Cancelled',
          'warning',
          `Successfully cancelled check-in for Room ${bookingToCancel.roomNumber}.`,
          4000
        );
      } catch (firestoreErr: any) {
        console.error("Firestore booking cancellation failed:", firestoreErr);
        alert(`CRITICAL FIRESTORE ERROR: Failed to cancel booking.\n\nError details: ${firestoreErr.message}`);
      }
    }
  };

  // Count metrics for header stats
  const totalRoomsCount = rooms.length;
  const occupiedCount = rooms.filter(r => r.status === 'Occupied').length;
  const availableCount = rooms.filter(r => r.status === 'Available').length;
  const maintenanceCount = rooms.filter(r => r.status === 'Maintenance').length;
  const cleaningCount = rooms.filter(r => r.status === 'Cleaning').length;

  // Get active bookings that are due for checkout within 2 hours (or overdue)
  const getDueSoonBookings = () => {
    const now = new Date().getTime() + (tick * 0); // Reactive dependency on 60s tick
    const checkOutTimeSetting = localStorage.getItem('globalCheckOutTime') || '12:00';
    return bookings.filter(b => {
      if (b.status !== 'CheckedIn') return false;
      const targetStr = b.checkOutDate.includes('T') ? b.checkOutDate : `${b.checkOutDate}T${checkOutTimeSetting}:00`;
      const checkoutTime = new Date(targetStr).getTime();
      const diffMs = checkoutTime - now;
      const diffHours = diffMs / (1000 * 60 * 60);
      return diffHours <= 2;
    });
  };

  const dueSoonBookings = getDueSoonBookings();
  const theme = getThemeClasses(isDarkMode);

  return (
    <div id="receptionist-dashboard-container" tabIndex={-1} className="bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-50 transition-colors duration-200 min-h-screen w-full flex flex-col md:flex-row font-sans outline-none">
      
      {/* Backdrop overlay */}
      {isSidebarOpen && (
        <div 
          onClick={() => setIsSidebarOpen(false)}
          className="fixed inset-0 bg-black/50 backdrop-blur-sm z-40 md:hidden"
        />
      )}
      
      {/* SIDEBAR (Desktop / Mobile Drawer) */}
      <aside className={`h-screen max-h-screen flex flex-col fixed inset-y-0 left-0 z-50 w-64 bg-white dark:bg-zinc-900 border-r border-zinc-200 dark:border-zinc-800 md:sticky md:top-0 transition-transform duration-300 ease-in-out shrink-0 ${
        isSidebarOpen 
          ? 'translate-x-0 flex' 
          : '-translate-x-full md:translate-x-0 hidden md:flex'
      }`}>
        <div className="p-6 border-b border-zinc-200 dark:border-zinc-800">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 flex items-center justify-center text-white font-extrabold shadow-sm">
              N
            </div>
            <div>
              <h1 className="font-bold tracking-tight leading-tight text-zinc-900 dark:text-zinc-50">Nabslodge<br/>{branch}</h1>
            </div>
          </div>
          <div className="px-3 py-2 text-xs font-mono rounded-xl border bg-zinc-50 dark:bg-zinc-900/60 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300">
            <div className="text-[10px] uppercase tracking-widest font-bold mb-0.5 text-zinc-400 dark:text-zinc-500">Receptionist</div>
            <div className="truncate" title={currentUser.name}>{currentUser.name}</div>
          </div>
        </div>

        <nav 
          className="flex-1 overflow-y-auto overscroll-contain py-4 px-4 space-y-1"
          style={{ WebkitOverflowScrolling: "touch" }}
        >
          <button
            onClick={() => { setActiveTab('rooms'); setIsSidebarOpen(false); }}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg text-base font-medium transition-colors md:rounded-xl md:text-xs md:font-bold transition-all whitespace-nowrap cursor-pointer ${
              activeTab === 'rooms'
                ? (isDarkMode ? 'bg-blue-600 text-white shadow-md shadow-blue-500/5' : 'bg-blue-600 text-white shadow-md shadow-blue-500/10')
                : (isDarkMode ? 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200' : 'text-zinc-700 hover:bg-zinc-100')
            }`}
          >
            <Bed className="w-4 h-4" />
            Room Board ({rooms.length})
          </button>
          
          <button
            onClick={() => { setActiveTab('reservations'); setIsSidebarOpen(false); }}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg text-base font-medium transition-colors md:rounded-xl md:text-xs md:font-bold transition-all whitespace-nowrap cursor-pointer ${
              activeTab === 'reservations'
                ? (isDarkMode ? 'bg-blue-600 text-white shadow-md shadow-blue-500/5' : 'bg-blue-600 text-white shadow-md shadow-blue-500/10')
                : (isDarkMode ? 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200' : 'text-zinc-700 hover:bg-zinc-100')
            }`}
          >
            <PlusCircle className="w-4 h-4" />
            Make Reservation
          </button>
          
          <button
            onClick={() => { setActiveTab('history'); setIsSidebarOpen(false); }}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg text-base font-medium transition-colors md:rounded-xl md:text-xs md:font-bold transition-all whitespace-nowrap cursor-pointer ${
              activeTab === 'history'
                ? (isDarkMode ? 'bg-blue-600 text-white shadow-md shadow-blue-500/5' : 'bg-blue-600 text-white shadow-md shadow-blue-500/10')
                : (isDarkMode ? 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200' : 'text-zinc-700 hover:bg-zinc-100')
            }`}
          >
            <Calendar className="w-4 h-4" />
            Booking History ({bookings.length})
          </button>

          <button
            onClick={() => { setActiveTab('activityLedger'); setIsSidebarOpen(false); }}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg text-base font-medium transition-colors md:rounded-xl md:text-xs md:font-bold transition-all whitespace-nowrap cursor-pointer ${
              activeTab === 'activityLedger'
                ? (isDarkMode ? 'bg-blue-600 text-white shadow-md shadow-blue-500/5' : 'bg-blue-600 text-white shadow-md shadow-blue-500/10')
                : (isDarkMode ? 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200' : 'text-zinc-700 hover:bg-zinc-100')
            }`}
          >
            <Receipt className="w-4 h-4" />
            Walk-In Activity Ledger
          </button>

          <div className={`mt-8 border-t pt-6 ${isDarkMode ? 'border-zinc-900' : 'border-slate-200'}`}>
            <h4 className={`text-[10px] font-mono uppercase tracking-widest px-4 mb-2 ${isDarkMode ? 'text-zinc-500' : 'text-slate-400'}`}>Security Status</h4>
            <div className={`flex items-center gap-2 px-4 text-xs font-medium ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>
              <MapPin className={`w-3.5 h-3.5 ${isDarkMode ? 'text-blue-400' : 'text-blue-600'}`} />
              Strict Isolation Active
            </div>
          </div>
        </nav>

        <div className={`p-4 border-t flex flex-col gap-2 transition-colors duration-300 ${isDarkMode ? 'border-zinc-800' : 'border-slate-200'}`}>
          <button
            onClick={onToggleTheme}
            className={`flex items-center justify-center gap-2 w-full py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              isDarkMode 
                ? 'bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800' 
                : 'bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 shadow-xs'
            }`}
          >
            {isDarkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            {isDarkMode ? 'Light Mode' : 'Dark Mode'}
          </button>
          <button
            onClick={() => { setShowSignOutModal(true); setIsSidebarOpen(false); }}
            className={`flex items-center justify-center gap-2 w-full py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              isDarkMode 
                ? 'bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20' 
                : 'bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 shadow-xs'
            }`}
          >
            <LogOut className="w-4 h-4" />
            Sign Out Shift
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 p-4 md:p-6 bg-zinc-50 dark:bg-zinc-950 min-h-screen overflow-y-auto transition-colors duration-300 flex flex-col">
        
        {/* Mobile Header (only visible on md-) */}
        <header className="w-full h-16 bg-white dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between px-4 sticky top-0 z-30 md:hidden mb-4 rounded-2xl">
          <div className="flex items-center gap-3">
            <button 
              onClick={() => setIsSidebarOpen(!isSidebarOpen)}
              className="p-2 rounded-xl border flex items-center justify-center transition-all cursor-pointer bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-350 hover:bg-slate-50 dark:hover:bg-zinc-800"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg flex items-center justify-center font-bold text-sm shadow-sm bg-blue-600 text-white">
                R
              </div>
              <h1 className="font-bold tracking-tight text-sm text-zinc-900 dark:text-zinc-50">{branch}</h1>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={onToggleTheme} className="p-1.5 rounded-lg border flex items-center justify-center transition-all cursor-pointer bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-blue-600 dark:text-blue-400 hover:bg-zinc-50 dark:hover:bg-zinc-800">
              {isDarkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button onClick={() => setShowSignOutModal(true)} className="p-1.5 border rounded-lg transition-all cursor-pointer bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:text-red-600 dark:hover:text-red-400 hover:bg-zinc-50 dark:hover:bg-zinc-800">
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* TOP-BAR REAL-TIME SEARCH & FILTER UTILITY */}
        <div className="max-w-7xl mx-auto w-full mb-6">
          <div className={`border rounded-3xl p-6 shadow-md transition-colors ${theme.card}`}>
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h2 className={`text-base font-extrabold tracking-tight ${isDarkMode ? 'text-zinc-50' : 'text-slate-900'}`}>
                  Receptionist Control Desk & Live Booking Queue
                </h2>
                <p className={`text-xs ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'} mt-1`}>
                  Manage room allocations, check-ins, and schedule future stays for Nabslodge <strong className="text-blue-500">{branch}</strong>.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => {
                    // Pre-fill defaults
                    const today = new Date();
                    const tomorrow = new Date();
                    tomorrow.setDate(today.getDate() + 1);
                    setFutureCheckIn(today.toISOString().slice(0, 10));
                    setFutureCheckOut(tomorrow.toISOString().slice(0, 10));
                    setFutureStayError('');
                    setShowFutureStayModal(true);
                  }}
                  className="px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl text-xs transition-all cursor-pointer shadow-md flex items-center gap-1.5"
                >
                  <PlusCircle className="w-4 h-4" /> Book Future Stay
                </button>
              </div>
            </div>

            {/* Case-Insensitive Search & Quick Filter Status Toggles */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mt-6">
              <div className="lg:col-span-2 relative">
                <Search className={`w-5 h-5 absolute left-4 top-3.5 ${isDarkMode ? 'text-zinc-500' : 'text-slate-400'}`} />
                <input
                  type="text"
                  value={searchFutureBookings}
                  onChange={(e) => setSearchFutureBookings(e.target.value)}
                  placeholder="Search Future Bookings (Guest Name, Phone, or Doc ID)..."
                  className={`block w-full pl-12 pr-4 py-3.5 rounded-2xl text-xs font-semibold focus:outline-none transition-colors border ${theme.input}`}
                />
              </div>

              <div className="relative">
                <select
                  value={futureStatusFilter}
                  onChange={(e) => setFutureStatusFilter(e.target.value as any)}
                  className={`block w-full px-4 py-3.5 rounded-2xl text-xs font-semibold focus:outline-none transition-colors border ${theme.input}`}
                >
                  <option value="All">All Statuses</option>
                  <option value="Active">Active (Confirmed + Checked-In)</option>
                  <option value="Pending Review">Pending Review</option>
                  <option value="Checked-In">Checked-In</option>
                  <option value="No Show">No Show</option>
                  <option value="Completed">Completed</option>
                </select>
              </div>
            </div>

            {/* Quick Badges */}
            <div className="flex flex-wrap gap-2 mt-4">
              {(['All', 'Active', 'Pending Review', 'Checked-In', 'No Show', 'Completed'] as const).map((st) => (
                <button
                  key={st}
                  onClick={() => setFutureStatusFilter(st)}
                  className={`px-3 py-1.5 rounded-xl text-[10px] font-bold tracking-wide transition-all cursor-pointer border ${
                    futureStatusFilter === st
                      ? 'bg-blue-600 border-blue-600 text-white shadow-md shadow-blue-500/10'
                      : (isDarkMode ? 'bg-zinc-850 border-zinc-800 hover:bg-zinc-800 text-zinc-400' : 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-600')
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* FRONT DESK REAL-TIME QUEUE RESULTS DISPLAY */}
        {(searchFutureBookings.trim() !== '' || futureStatusFilter !== 'All') && (
          <div className="max-w-7xl mx-auto w-full mb-6">
            <div className={`border rounded-3xl p-5 shadow-sm ${theme.card}`}>
              <div className="flex justify-between items-center mb-4">
                <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-zinc-400">
                  Search & Queue Results
                </h3>
                <button
                  onClick={() => {
                    setSearchFutureBookings('');
                    setFutureStatusFilter('All');
                  }}
                  className="text-[10px] text-blue-500 hover:underline font-bold"
                >
                  Clear Filters
                </button>
              </div>

              {(() => {
                const query = searchFutureBookings.toLowerCase().trim();
                const filtered = bookings.filter(b => {
                  // search query
                  if (query) {
                    const matchesSearch = b.guestName.toLowerCase().includes(query) ||
                      b.guestContact.toLowerCase().includes(query) ||
                      b.id.toLowerCase().includes(query);
                    if (!matchesSearch) return false;
                  }

                  // status filter mapping
                  if (futureStatusFilter === 'Active') {
                    return b.status === 'Confirmed' || b.status === 'CheckedIn';
                  } else if (futureStatusFilter === 'Pending Review') {
                    return b.status === 'Confirmed' && (b.paymentStatus === 'Partial' || b.paymentStatus === 'Unpaid' || b.paymentStatus === 'Partially Paid (50% Deposit)');
                  } else if (futureStatusFilter === 'Checked-In') {
                    return b.status === 'CheckedIn';
                  } else if (futureStatusFilter === 'No Show') {
                    return b.status === 'No Show';
                  } else if (futureStatusFilter === 'Completed') {
                    return b.status === 'CheckedOut';
                  }

                  return true;
                });

                if (filtered.length === 0) {
                  return (
                    <div className="py-8 text-center text-xs text-zinc-500 font-medium">
                      No matching reservations found in the active branch queue.
                    </div>
                  );
                }

                return (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-zinc-200 dark:border-zinc-800 text-[10px] font-mono uppercase text-zinc-400">
                          <th className="py-3 px-2 font-bold">Booking Ref</th>
                          <th className="py-3 px-2 font-bold">Guest Info</th>
                          <th className="py-3 px-2 font-bold">Room</th>
                          <th className="py-3 px-2 font-bold">Dates / Duration</th>
                          <th className="py-3 px-2 font-bold">Payment Status</th>
                          <th className="py-3 px-2 font-bold text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-100 dark:divide-zinc-850">
                        {filtered.map(b => {
                          const start = new Date(b.checkInDate);
                          const end = new Date(b.checkOutDate);
                          const diffTime = end.getTime() - start.getTime();
                          const nights = Math.max(1, Math.ceil(diffTime / (1000 * 60 * 60 * 24)));
                          
                          return (
                            <tr key={b.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-900/40 transition-colors">
                              <td className="py-3.5 px-2 font-mono font-bold text-zinc-500">
                                #{b.id.substring(5, 11).toUpperCase()}
                              </td>
                              <td className="py-3.5 px-2">
                                <span className="font-bold block text-zinc-900 dark:text-zinc-100">{b.guestName}</span>
                                <span className="text-[10px] text-zinc-400 block font-mono">{b.guestContact}</span>
                              </td>
                              <td className="py-3.5 px-2 font-semibold">Room {b.roomNumber}</td>
                              <td className="py-3.5 px-2 font-mono text-[10px]">
                                <div>In: {b.checkInDate}</div>
                                <div className="text-zinc-400">Out: {b.checkOutDate} ({nights} {nights === 1 ? 'Night' : 'Nights'})</div>
                              </td>
                              <td className="py-3.5 px-2">
                                <span className={`px-2 py-0.5 rounded text-[9px] font-bold uppercase ${
                                  b.paymentStatus === 'Paid'
                                    ? 'bg-emerald-500/10 text-emerald-500'
                                    : b.paymentStatus === 'Partially Paid (50% Deposit)' || b.paymentStatus === 'Partial'
                                      ? 'bg-amber-500/10 text-amber-500'
                                      : 'bg-red-500/10 text-red-500'
                                }`}>
                                  {b.paymentStatus}
                                </span>
                                <span className="block text-[10px] text-zinc-500 mt-1 font-mono">
                                  Paid: GH₵{b.amountPaid ?? b.deposit ?? b.amountReceived ?? b.totalPrice} / GH₵{b.totalPrice}
                                </span>
                              </td>
                              <td className="py-3.5 px-2 text-right">
                                <div className="flex gap-2 justify-end">
                                  {b.status === 'Confirmed' && (
                                    <>
                                      <button
                                        onClick={() => {
                                          setArrivalBooking(b);
                                          const depositPaid = Number(b.amountPaid ?? b.deposit ?? b.amountReceived ?? 0);
                                          const totalPrice = Number(b.totalPrice ?? 0);
                                          const bal = totalPrice - depositPaid;
                                          setArrivalAmountReceived(bal);
                                          setShowArrivalModal(true);
                                        }}
                                        className="px-2.5 py-1.5 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-lg text-[10px] transition-all cursor-pointer flex items-center gap-1"
                                      >
                                        <UserCheck className="w-3 h-3" /> Process Check-In
                                      </button>
                                      <button
                                        disabled={isProcessingAction}
                                        onClick={() => handleMarkNoShow(b)}
                                        className="px-2.5 py-1.5 bg-red-600 hover:bg-red-500 text-white font-bold rounded-lg text-[10px] transition-all cursor-pointer flex items-center gap-1 disabled:opacity-50"
                                      >
                                        {isProcessingAction ? (
                                          <RefreshCw className="w-3 h-3 animate-spin" />
                                        ) : (
                                          'Mark No Show'
                                        )}
                                      </button>
                                    </>
                                  )}
                                  {b.status === 'CheckedIn' && (
                                    <span className="text-[10px] text-emerald-500 font-bold px-2 py-1 bg-emerald-500/10 rounded-md uppercase">
                                      Active Checked-In
                                    </span>
                                  )}
                                  {b.status === 'No Show' && (
                                    <span className="text-[10px] text-zinc-500 font-bold px-2 py-1 bg-zinc-500/10 rounded-md uppercase">
                                      No Show (Released)
                                    </span>
                                  )}
                                  {b.status === 'CheckedOut' && (
                                    <span className="text-[10px] text-zinc-400 font-bold px-2 py-1 bg-zinc-400/10 rounded-md uppercase">
                                      Completed
                                    </span>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                );
              })()}
            </div>
          </div>
        )}

        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-4 gap-6 items-stretch w-full mb-6">
          
          {/* Left Side: Rooms Management Panel */}
          <div className="lg:col-span-3 space-y-6">
          
          {/* Due Soon / Overdue Check-out Alerts */}
          {dueSoonBookings.length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              className={`border rounded-3xl p-5 space-y-3.5 shadow-xs ${isDarkMode ? 'border-amber-500/40 bg-amber-900/20' : 'border-amber-500/30 bg-amber-50'}`}
            >
              <div className="flex justify-between items-center">
                <div className="flex items-center gap-2.5">
                  <div className={`w-2.5 h-2.5 rounded-full animate-pulse shrink-0 ${isDarkMode ? 'bg-amber-400' : 'bg-amber-500'}`} />
                  <AlertTriangle className={`w-5 h-5 shrink-0 ${isDarkMode ? 'text-amber-400' : 'text-amber-600'}`} />
                  <div>
                    <h3 className={`font-bold text-xs font-mono uppercase tracking-widest ${isDarkMode ? 'text-amber-300' : 'text-amber-800'}`}>
                      Check-out Action Flags ({dueSoonBookings.length})
                    </h3>
                    <p className={`text-[11px] mt-0.5 ${isDarkMode ? 'text-amber-400/80' : 'text-amber-700'}`}>
                      The following guest sessions are due or overdue for checkout. Please process clearance.
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {dueSoonBookings.map((b) => {
                  const checkOutTimeSetting = localStorage.getItem('globalCheckOutTime') || '12:00';
                  const targetStr = b.checkOutDate.includes('T') ? b.checkOutDate : `${b.checkOutDate}T${checkOutTimeSetting}:00`;
                  const checkoutTime = new Date(targetStr).getTime();
                  const now = new Date().getTime();
                  const diffMs = checkoutTime - now;
                  const isOverdue = diffMs < 0;
                  const absDiffMin = Math.round(Math.abs(diffMs) / (1000 * 60));
                  const hours = Math.floor(absDiffMin / 60);
                  const mins = absDiffMin % 60;
                  
                  const timeLeftStr = isOverdue
                    ? `🚨 OVERDUE CHECK-OUT (${hours > 0 ? `${hours}h ` : ''}${mins}m overdue)`
                    : `⚠️ Approaching Check-Out (Under 2 Hours - ${hours > 0 ? `${hours}h ` : ''}${mins}m remaining)`;

                  return (
                    <div 
                      key={b.id}
                      className={`border p-3.5 rounded-2xl flex justify-between items-center gap-3 transition-all ${
                        isDarkMode
                          ? isOverdue ? 'bg-red-950/40 border-red-500/40' : 'bg-rose-950/20 border-rose-500/30 animate-pulse'
                          : isOverdue ? 'bg-red-50 border-red-200' : 'bg-rose-50 border-rose-200 animate-pulse'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-black text-sm text-slate-900 dark:text-white">
                            Room {b.roomNumber}
                          </span>
                          <span className={`px-2 py-0.5 text-[9px] font-mono font-bold rounded-md uppercase ${
                            isOverdue
                              ? 'bg-red-500/15 text-red-500 font-extrabold'
                              : 'bg-rose-500/15 text-rose-600 dark:text-rose-400 font-bold'
                          }`}>
                            {timeLeftStr}
                          </span>
                        </div>
                        <div className="text-[11px] font-semibold text-slate-700 dark:text-zinc-300 mt-1 truncate">
                          {b.guestName}
                        </div>
                      </div>

                      <button
                        onClick={() => {
                          const room = rooms.find(r => r.id === b.roomId);
                          if (room) {
                            handleOpenInvoice(room);
                          }
                        }}
                        className="px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-white font-bold rounded-xl text-[10px] transition-all flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <UserMinus className="w-3.5 h-3.5" /> Clear
                      </button>
                    </div>
                  );
                })}
              </div>
            </motion.div>
          )}

          {activeTab === 'rooms' && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-6 flex-1 w-full"
            >
              {/* Controls: search and room-status filters */}
              <div className={`border rounded-3xl p-5 space-y-4 transition-colors ${
                theme.card
              }`}>
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                  <div>
                    <h2 className={`text-sm font-mono uppercase tracking-widest ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>Room Board • Nabslodge {branch}</h2>
                    <p className={`text-[11px] mt-0.5 ${isDarkMode ? 'text-zinc-500' : 'text-slate-450'}`}>Control live availability and guest checks.</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    {/* Grid / Table Toggle */}
                    <div className="flex gap-1 bg-slate-100 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-850 p-1 rounded-xl">
                      <button
                        type="button"
                        onClick={() => setViewMode('grid')}
                        className={`p-1.5 rounded-lg transition-all cursor-pointer ${
                          viewMode === 'grid'
                            ? 'bg-blue-600 text-white shadow-xs'
                            : 'text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200'
                        }`}
                        title="Grid View"
                      >
                        <LayoutGrid className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewMode('table')}
                        className={`p-1.5 rounded-lg transition-all cursor-pointer ${
                          viewMode === 'table'
                            ? 'bg-blue-600 text-white shadow-xs'
                            : 'text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200'
                        }`}
                        title="Table View"
                      >
                        <Table className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Status pills inside the container */}
                    <div className={`flex flex-wrap gap-2 text-[10px] font-mono p-1 rounded-xl border ${
                      isDarkMode ? 'bg-zinc-950 border-zinc-850' : 'bg-slate-50 border-slate-200'
                    }`}>
                      <button
                        onClick={() => setRoomStatusFilter('All')}
                        className={`px-3 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                          roomStatusFilter === 'All' 
                            ? (isDarkMode ? 'bg-zinc-800 text-white' : 'bg-blue-600 text-white') 
                            : (isDarkMode ? 'text-zinc-500 hover:text-zinc-300' : 'text-slate-550 hover:text-slate-900')
                        }`}
                      >
                        All ({totalRoomsCount})
                      </button>
                      <button
                        onClick={() => setRoomStatusFilter('Available')}
                        className={`px-3 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                          roomStatusFilter === 'Available' 
                            ? (isDarkMode ? 'bg-emerald-500/15 text-emerald-400' : 'bg-emerald-600 text-white') 
                            : (isDarkMode ? 'text-zinc-500 hover:text-emerald-400' : 'text-slate-550 hover:text-emerald-600')
                        }`}
                      >
                        Available ({availableCount})
                      </button>
                      <button
                        onClick={() => setRoomStatusFilter('Occupied')}
                        className={`px-3 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                          roomStatusFilter === 'Occupied' 
                            ? (isDarkMode ? 'bg-blue-500/15 text-blue-400' : 'bg-blue-600 text-white') 
                            : (isDarkMode ? 'text-zinc-500 hover:text-blue-400' : 'text-slate-550 hover:text-blue-600')
                        }`}
                      >
                        Occupied ({occupiedCount})
                      </button>
                      <button
                        onClick={() => setRoomStatusFilter('Cleaning')}
                        className={`px-3 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                          roomStatusFilter === 'Cleaning' 
                            ? (isDarkMode ? 'bg-amber-500/15 text-amber-500' : 'bg-amber-500 text-white') 
                            : (isDarkMode ? 'text-zinc-500 hover:text-amber-500' : 'text-slate-550 hover:text-amber-600')
                        }`}
                      >
                        Cleaning ({cleaningCount})
                      </button>
                      <button
                        onClick={() => setRoomStatusFilter('Maintenance')}
                        className={`px-3 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                          roomStatusFilter === 'Maintenance' 
                            ? (isDarkMode ? 'bg-blue-900/35 text-blue-300' : 'bg-blue-600 text-white') 
                            : (isDarkMode ? 'text-zinc-500 hover:text-blue-400' : 'text-slate-550 hover:text-blue-600')
                        }`}
                      >
                        Maintenance ({maintenanceCount})
                      </button>
                    </div>
                  </div>
                </div>

                {/* Live searching for rooms */}
                <div className="relative">
                  <div className={`absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none ${isDarkMode ? 'text-zinc-500' : 'text-slate-400'}`}>
                    <Search className="w-4 h-4" />
                  </div>
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search rooms by number, type, or price..."
                    className={`block w-full pl-10 pr-3 py-2.5 rounded-xl text-xs focus:outline-none transition-colors ${theme.input}`}
                  />
                </div>
              </div>

              {/* Rooms Render View */}
              {viewMode === 'table' ? (
                <div className={`border rounded-2xl overflow-hidden ${theme.tableContainer}`}>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className={`border-b font-mono uppercase tracking-wider text-[10px] ${
                          theme.tableHeader
                        }`}>
                          <th className="p-4 font-bold">Room</th>
                          <th className="p-4 font-bold">Type</th>
                          <th className="p-4 font-bold">Price / Night</th>
                          <th className="p-4 font-bold">Max Guests</th>
                          <th className="p-4 font-bold">Status</th>
                          <th className="p-4 font-bold">Amenities</th>
                          <th className="p-4 font-bold text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-zinc-850">
                        {rooms
                          .filter(r => roomStatusFilter === 'All' || r.status === roomStatusFilter)
                          .filter(r => {
                            const query = searchQuery.toLowerCase().trim();
                            return (
                              r.roomNumber.toLowerCase().includes(query) ||
                              r.roomType.toLowerCase().includes(query) ||
                              r.price.toString().includes(query)
                            );
                          })
                          .map((room) => {
                            const isOccupied = room.status === 'Occupied';
                            const isMaintenance = room.status === 'Maintenance';
                      const isCleaning = room.status === 'Cleaning';
                            const activeBooking = isOccupied ? bookings.find(b => b.roomId === room.id && b.status === 'CheckedIn') : null;

                            return (
                              <tr key={room.id} className={`transition-colors ${theme.tableRowHover}`}>
                                <td className="p-4 font-bold font-mono text-sm">{room.roomNumber}</td>
                                <td className="p-4">
                                  <span className="font-semibold block">{room.roomType}</span>
                                  {isOccupied && activeBooking && (
                                    <span className="text-[10px] text-blue-500 dark:text-blue-400 block font-medium mt-0.5">
                                      Guest: {activeBooking.guestName}
                                    </span>
                                  )}
                                </td>
                                <td className="p-4 font-mono font-bold text-blue-600 dark:text-blue-400">
                                  GH₵{room.price.toFixed(2)}
                                </td>
                                <td className="p-4 font-mono">{room.maxGuests || 2} guests</td>
                                <td className="p-4">
                                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold font-mono uppercase border ${getRoomStatusClasses(room.status, isDarkMode)}`}>
                                    {room.status}
                                  </span>
                                </td>
                                <td className="p-4">
                                  <div className="flex flex-wrap gap-1 max-w-[200px]">
                                    {room.amenities.slice(0, 3).map((a, idx) => (
                                      <span key={idx} className={`text-[9px] font-semibold px-1.5 py-0.5 rounded border ${isDarkMode ? 'bg-zinc-950 text-emerald-500 border-emerald-900/30' : 'bg-white text-emerald-600 border-emerald-200'}`}>
                                        {a}
                                      </span>
                                    ))}
                                    {room.amenities.length > 3 && (
                                      <span className={`text-[9px] font-semibold px-1.5 py-0.5 rounded border ${isDarkMode ? 'bg-zinc-950 text-emerald-500 border-emerald-900/30' : 'bg-white text-emerald-600 border-emerald-200'}`}>+{room.amenities.length - 3} more</span>
                                    )}
                                  </div>
                                </td>
                                <td className="p-4 text-right">
                                  <div className="flex gap-1.5 justify-end">
                                    {room.status === 'Available' && (
                                      <button
                                        onClick={() => handleOpenBooking(room)}
                                        className="px-2.5 py-1 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-lg text-[10px] cursor-pointer"
                                      >
                                        Book
                                      </button>
                                    )}
                                    {room.status === 'Occupied' && (
                                      <button
                                        onClick={() => handleOpenInvoice(room)}
                                        className="px-2.5 py-1 border border-blue-500/20 hover:bg-blue-600 hover:text-white rounded-lg text-[10px] font-bold text-blue-500 dark:text-blue-400 cursor-pointer"
                                      >
                                        Check Out
                                      </button>
                                    )}
                                    {room.status === 'Maintenance' && (
                                      <button
                                        onClick={() => handleToggleMaintenance(room)}
                                        className="px-2.5 py-1 border border-emerald-500/30 text-emerald-500 hover:bg-emerald-500/10 rounded-lg text-[10px] font-bold cursor-pointer"
                                      >
                                        Make Available
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {rooms
                    .filter(r => roomStatusFilter === 'All' || r.status === roomStatusFilter)
                    .filter(r => {
                      const query = searchQuery.toLowerCase().trim();
                      return (
                        r.roomNumber.toLowerCase().includes(query) ||
                        r.roomType.toLowerCase().includes(query) ||
                        r.price.toString().includes(query)
                      );
                    })
                    .map((room) => {
                      const isOccupied = room.status === 'Occupied';
                      const isMaintenance = room.status === 'Maintenance';
                      const isCleaning = room.status === 'Cleaning';
                      const activeBooking = isOccupied ? bookings.find(b => b.roomId === room.id && b.status === 'CheckedIn') : null;

                      return (
                        <div 
                          key={room.id}
                          className={`border rounded-2xl p-5 space-y-4 relative overflow-hidden transition-all duration-300 ${
                            theme.card} hover:border-blue-500/50 ${isOccupied ? 'border-blue-500/20' : isMaintenance ? 'border-red-500/20' : isCleaning ? 'border-amber-500/20' : ''}`}
                        >
                          {/* Header */}
                          <div className="flex justify-between items-start">
                            <div>
                              <span className={`text-[10px] font-mono uppercase tracking-wider block ${isDarkMode ? 'text-zinc-500' : 'text-slate-400'}`}>Nabslodge Room</span>
                              <span className={`text-2xl font-black font-mono ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>{room.roomNumber}</span>
                            </div>

                            <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold font-mono border uppercase tracking-wider ${getRoomStatusClasses(room.status, isDarkMode)}`}>
                              {room.status}
                            </span>
                          </div>

                          {/* Notifications */}
                          {isMaintenance && (
                            <div className="bg-red-500/10 border border-red-500/20 text-red-600 dark:text-red-400 text-xs font-bold px-3 py-2 rounded-xl flex items-center gap-2">
                              <AlertTriangle className="w-4 h-4" />
                              Pending Maintenance: {room.description || 'Needs inspection'}
                            </div>
                          )}

                          {isOccupied && activeBooking && (() => {
                            const targetStr = activeBooking.checkOutDate.includes('T') ? activeBooking.checkOutDate : `${activeBooking.checkOutDate}T12:00:00`;
                            const checkoutTime = new Date(targetStr).getTime();
                            const now = new Date().getTime();
                            const diffMs = checkoutTime - now;
                            const isOverdue = diffMs < 0;
                            const hours = diffMs / (1000 * 60 * 60);

                            if (hours <= 2 || isOverdue) {
                              return (
                                <div className={`bg-amber-500/10 border border-amber-500/20 text-xs font-bold px-3 py-2 rounded-xl flex items-center gap-2 ${isOverdue ? 'text-red-600 dark:text-red-400 border-red-500/20 bg-red-500/10' : 'text-amber-600 dark:text-amber-400'}`}>
                                  <Clock className="w-4 h-4" />
                                  {isOverdue ? 'Overdue for check-out' : 'Check-out approaching'}
                                </div>
                              );
                            }
                            return null;
                          })()}

                          {/* Room Type and Price */}
                          <div>
                            <h4 className={`font-bold text-sm leading-none ${isDarkMode ? 'text-zinc-100' : 'text-slate-800'}`}>{room.roomType}</h4>
                            <p className={`text-xs font-mono font-extrabold mt-1.5 ${isDarkMode ? 'text-blue-400' : 'text-blue-600'}`}>
                              GH₵{room.price.toFixed(2)} / night • Max {room.maxGuests || 2} Guest{(room.maxGuests || 2) > 1 ? 's' : ''}
                            </p>
                          </div>

                          {/* Active Guest Info if Occupied */}
                          {isOccupied && activeBooking && (
                            <div className={`border p-3.5 rounded-xl space-y-1.5 text-xs transition-colors ${
                              isDarkMode ? 'bg-zinc-950 border-zinc-850' : 'bg-slate-50 border-slate-100'
                            }`}>
                              <div className={`flex justify-between text-[11px] border-b pb-1.5 ${
                                isDarkMode ? 'text-zinc-500 border-zinc-900' : 'text-slate-400 border-slate-200'
                              }`}>
                                <span>Active Guest Info</span>
                                <span className={`flex items-center gap-1 font-semibold ${isDarkMode ? 'text-blue-400' : 'text-blue-600'}`}>
                                  <Clock className="w-3 h-3" /> Checked In
                                </span>
                              </div>
                              <div className={`font-bold pt-0.5 ${isDarkMode ? 'text-zinc-200' : 'text-slate-800'}`}>{activeBooking.guestName}</div>
                              <div className={`text-[11px] flex items-center gap-1.5 ${isDarkMode ? 'text-zinc-400' : 'text-slate-550'}`}>
                                <Phone className={`w-3.5 h-3.5 ${isDarkMode ? 'text-zinc-500' : 'text-slate-450'}`} /> {activeBooking.guestContact}
                              </div>
                              <div className={`text-[11px] flex items-center gap-1.5 ${isDarkMode ? 'text-zinc-400' : 'text-slate-550'}`}>
                                <Calendar className={`w-3.5 h-3.5 ${isDarkMode ? 'text-zinc-500' : 'text-slate-450'}`} /> {activeBooking.checkInDate} to {activeBooking.checkOutDate}
                              </div>
                              <div className="flex justify-between items-center text-[11px] pt-1.5">
                                <span className={isDarkMode ? 'text-zinc-500' : 'text-slate-400'}>Invoice: <strong className={`font-mono ${isDarkMode ? 'text-zinc-300' : 'text-slate-700'}`}>GH₵{activeBooking.totalPrice.toFixed(2)}</strong></span>
                                <span className={`px-2 py-0.5 rounded text-[10px] font-bold font-mono uppercase ${
                                  activeBooking.paymentStatus === 'Paid'
                                    ? 'bg-emerald-500/10 text-emerald-400'
                                    : activeBooking.paymentStatus === 'Partial'
                                    ? 'bg-blue-500/10 text-blue-400'
                                    : 'bg-red-500/10 text-red-400'
                                }`}>
                                  {activeBooking.paymentStatus}
                                </span>
                              </div>
                            </div>
                          )}

                          {/* Amenities list */}
                          {!isOccupied && room.amenities.length > 0 && (
                            <div className="flex flex-wrap gap-1 pt-1.5">
                              {room.amenities.map((a, idx) => (
                                <span key={idx} className={`text-[9px] font-semibold px-2 py-0.5 rounded border ${
                                  isDarkMode ? 'bg-zinc-950 text-emerald-500 border-emerald-900/30' : 'bg-white text-emerald-600 border-emerald-200'
                                }`}>
                                  {a}
                                </span>
                              ))}
                            </div>
                          )}

                          {/* Quick Shift actions */}
                          <div className={`pt-2 border-t flex flex-col gap-2 ${isDarkMode ? 'border-zinc-850/60' : 'border-slate-100'}`}>
                            
                            <select
                               value={room.status}
                               onChange={(e) => handleUpdateRoomStatus(room, e.target.value as RoomStatus)}
                               disabled={room.status === 'Occupied'}
                               className={`w-full p-2 text-xs font-bold rounded-xl outline-none border transition-colors ${
                                 room.status === 'Occupied' ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
                               } ${
                                 isDarkMode
                                  ? 'bg-zinc-950 border-zinc-800 text-zinc-300 focus:border-zinc-700'
                                  : 'bg-slate-50 border-slate-200 text-slate-700 focus:border-slate-300'
                               }`}
                            >
                              <option value="Available">Available</option>
                              <option value="Occupied">Occupied</option>
                              <option value="Maintenance">Maintenance</option>
                              <option value="Cleaning">Cleaning</option>
                            </select>

                            {room.status === 'Available' && (
                              <button
                                onClick={() => handleOpenBooking(room)}
                                className={`w-full py-2 font-bold rounded-xl text-xs transition-all flex items-center justify-center gap-2 cursor-pointer shadow-md ${
                                  isDarkMode 
                                    ? 'bg-blue-600 hover:bg-blue-550 text-white shadow-blue-500/5' 
                                    : 'bg-blue-600 hover:bg-blue-500 text-white shadow-blue-500/10'
                                }`}
                              >
                                <UserCheck className="w-3.5 h-3.5" /> Book / Check-In
                              </button>
                            )}

                            {room.status === 'Occupied' && (
                              <button
                                onClick={() => handleOpenInvoice(room)}
                                className={`w-full py-2 border rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
                                  isDarkMode 
                                    ? 'bg-zinc-950 hover:bg-blue-500 hover:text-zinc-950 border-zinc-800 hover:border-blue-500 text-zinc-300' 
                                    : 'bg-white hover:bg-blue-600 hover:text-white border-slate-200 hover:border-blue-600 text-slate-700 shadow-xs'
                                }`}
                              >
                                <UserMinus className="w-3.5 h-3.5" /> Process Check-Out
                              </button>
                            )}
                          </div>

                        </div>
                      );
                    })}

                  {rooms.length === 0 && (
                    <div className={`col-span-1 md:col-span-2 py-12 text-center rounded-3xl border transition-colors ${
                      isDarkMode ? 'bg-zinc-900 border-zinc-800 text-zinc-500' : 'bg-white border-slate-200 text-slate-400 shadow-xs'
                    }`}>
                      <Bed className={`w-8 h-8 mx-auto mb-2 ${isDarkMode ? 'text-zinc-700' : 'text-slate-300'}`} />
                      <p className="text-xs font-semibold">No rooms listed in Nabslodge {branch}. Contact General Manager.</p>
                    </div>
                  )}
                </div>
              )}
            </motion.div>
          )}

          {activeTab === 'reservations' && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className={`border rounded-3xl p-6 space-y-6 transition-colors ${
                theme.card
              }`}
            >
              <div>
                <h2 className={`text-sm font-mono uppercase tracking-widest ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>
                  New Reservation Desk
                </h2>
                <p className={`text-[11px] mt-0.5 ${isDarkMode ? 'text-zinc-500' : 'text-slate-450'}`}>
                  Select an available room at Nabslodge {branch} and register the guest.
                </p>
              </div>

              {/* Ensure scrollable form box and confirm button visibility */}
              <form onSubmit={handleInlineReservationSubmit} className="space-y-4 max-h-[60vh] overflow-y-auto pr-2 scrollbar-thin">
                {/* ... */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-zinc-400 mb-1.5 font-bold">
                      Select Available Room *
                    </label>
                    <select
                      required
                      value={resRoomId}
                      onChange={(e) => setResRoomId(e.target.value)}
                      className={`block w-full px-3.5 py-2.5 rounded-xl text-xs focus:outline-none transition-colors ${theme.input}`}
                    >
                      <option value="">-- Choose a room --</option>
                      {rooms
                        .filter(r => r.status === 'Available')
                        .map(r => (
                          <option key={r.id} value={r.id}>
                            Room {r.roomNumber} - {r.roomType} (GH₵{r.price}/night)
                          </option>
                        ))
                      }
                    </select>
                    {rooms.filter(r => r.status === 'Available').length === 0 && (
                      <p className="text-[10px] text-red-500 mt-1 font-semibold">⚠ No rooms are currently available for booking.</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-zinc-400 mb-1.5 font-bold">
                      Payment Status *
                    </label>
                    <select
                      value={resPayment}
                      onChange={(e) => setResPayment(e.target.value as PaymentStatus)}
                      className={`block w-full px-3.5 py-2.5 rounded-xl text-xs focus:outline-none transition-colors ${theme.input}`}
                    >
                      <option value="Paid">Paid In Full</option>
                      <option value="Partial">Partial Deposit Paid</option>
                      <option value="Unpaid">Unpaid / Cash on Checkout</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-zinc-400 mb-1.5 font-bold">
                      Guest Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={resGuestName}
                      onChange={(e) => setResGuestName(e.target.value)}
                      placeholder="e.g. Sualah Tellem"
                      className={`block w-full px-3.5 py-2.5 rounded-xl text-xs focus:outline-none transition-colors ${theme.input}`}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-zinc-400 mb-1.5 font-bold">
                      Guest Contact Number *
                    </label>
                    <input
                      type="text"
                      required
                      value={resGuestContact}
                      onChange={(e) => setResGuestContact(e.target.value)}
                      placeholder="e.g. 0245551122"
                      className={`block w-full px-3.5 py-2.5 rounded-xl text-xs focus:outline-none transition-colors ${theme.input}`}
                    />
                  </div>
                </div>

                <div className="relative">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-zinc-400 mb-1.5 font-bold">
                        Check-In Date & Time *
                      </label>
                      <button
                        type="button"
                        onClick={() => setShowCalendarPopover(!showCalendarPopover)}
                        className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs text-left cursor-pointer focus:outline-none transition-colors border ${
                          showCalendarPopover ? 'border-blue-500 ring-2 ring-blue-500/10' : 'border-zinc-200 dark:border-zinc-800'
                        } ${theme.input}`}
                      >
                        <span className={resCheckIn ? "" : "text-zinc-400 dark:text-zinc-550"}>
                          {resCheckIn ? formatReadableDateTime(resCheckIn) : "Select check-in date"}
                        </span>
                        <Calendar className="w-4 h-4 text-zinc-400" />
                      </button>
                    </div>

                    <div>
                      <label className="block text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-zinc-400 mb-1.5 font-bold">
                        Check-Out Date & Time *
                      </label>
                      <button
                        type="button"
                        onClick={() => setShowCalendarPopover(!showCalendarPopover)}
                        className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs text-left cursor-pointer focus:outline-none transition-colors border ${
                          showCalendarPopover ? 'border-blue-500 ring-2 ring-blue-500/10' : 'border-zinc-200 dark:border-zinc-800'
                        } ${theme.input}`}
                      >
                        <span className={resCheckOut ? "" : "text-zinc-400 dark:text-zinc-550"}>
                          {resCheckOut ? formatReadableDateTime(resCheckOut) : "Select check-out date"}
                        </span>
                        <Calendar className="w-4 h-4 text-zinc-400" />
                      </button>
                    </div>
                  </div>

                  {showCalendarPopover && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center pointer-events-auto">
                      {/* Dark Backdrop dimming layer */}
                      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setShowCalendarPopover(false)} />
                      
                      {/* Active Calendar Content Box */}
                      <div className="relative z-50 w-[95%] max-w-sm rounded-2xl p-4 shadow-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-4 animate-in fade-in zoom-in-95 duration-150">
                        <div className="flex justify-between items-center pb-2 border-b border-zinc-100 dark:border-zinc-800">
                          <div className="text-[10px] font-semibold text-zinc-500 dark:text-zinc-400">
                            {!resRoomId ? (
                              <span className="text-amber-500 font-bold">⚠ Select a room above to show live availability</span>
                            ) : (
                              <span className="text-emerald-500 font-bold">✓ Showing live room availability</span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => setShowCalendarPopover(false)}
                            className="px-2 py-1 text-[10px] font-bold text-zinc-500 dark:text-zinc-400 hover:text-blue-500 border border-zinc-200 dark:border-zinc-800 rounded-lg hover:border-blue-500 transition-colors cursor-pointer"
                          >
                            Done
                          </button>
                        </div>

                        <RoomBookingCalendar
                          roomId={resRoomId}
                          bookings={bookings}
                          checkInDate={resCheckIn}
                          checkOutDate={resCheckOut}
                          onDatesChange={(inDate, outDate) => {
                            let finalIn = inDate;
                            let finalOut = outDate;
                            
                            if (inDate) {
                              finalIn = `${inDate.split('T')[0]}T${globalCheckInTime}`;
                            }
                            if (outDate) {
                              finalOut = `${outDate.split('T')[0]}T${globalCheckOutTime}`;
                            }

                            setResCheckIn(finalIn);
                            setResCheckOut(finalOut);
                          }}
                          isDarkMode={isDarkMode}
                        />

                        <div className="grid grid-cols-2 gap-3 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                          <div>
                            <label className="block text-[10px] font-mono uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1 font-bold flex items-center gap-1">
                              Check-In Time <span className="text-zinc-400 dark:text-zinc-550">(Locked)</span>
                            </label>
                            <input
                              type="time"
                              disabled={true}
                              value={globalCheckInTime}
                              className={`block w-full px-2.5 py-1.5 rounded-lg text-xs focus:outline-none transition-colors border opacity-60 cursor-not-allowed ${
                                isDarkMode 
                                  ? 'bg-zinc-950 border-zinc-850 text-zinc-400' 
                                  : 'bg-slate-100 border-slate-200 text-slate-500 shadow-xs'
                              }`}
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-mono uppercase tracking-wider text-slate-500 dark:text-zinc-400 mb-1 font-bold flex items-center gap-1">
                              Check-Out Time <span className="text-zinc-400 dark:text-zinc-550">(Locked)</span>
                            </label>
                            <input
                              type="time"
                              disabled={true}
                              value={globalCheckOutTime}
                              className={`block w-full px-2.5 py-1.5 rounded-lg text-xs focus:outline-none transition-colors border opacity-60 cursor-not-allowed ${
                                isDarkMode 
                                  ? 'bg-zinc-950 border-zinc-850 text-zinc-400' 
                                  : 'bg-slate-100 border-slate-200 text-slate-500 shadow-xs'
                              }`}
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {resError && (
                  <div className="p-3 bg-red-950/40 border border-red-900 text-xs text-red-400 rounded-xl font-mono">
                    ⚠ {resError}
                  </div>
                )}

                <div className="pt-4 flex justify-end">
                  <button
                    type="submit"
                    className="px-6 py-3 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl text-xs shadow-md transition-all cursor-pointer flex items-center gap-2"
                  >
                    <UserCheck className="w-4 h-4" />
                    Confirm Booking & Check-In
                  </button>
                </div>
              </form>

              {/* Today's Check-Ins & Check-Outs */}
              <div className="mt-8 border-t pt-8 dark:border-zinc-800">
                <div className="flex justify-between items-center mb-4">
                  <div>
                    <h3 className={`text-xs font-mono uppercase tracking-widest font-bold ${isDarkMode ? 'text-zinc-300' : 'text-slate-800'}`}>
                      Today's Check-Ins & Check-Outs
                    </h3>
                  </div>
                  <div className="relative w-64">
                    <Search className={`w-3.5 h-3.5 absolute left-3 top-2.5 ${isDarkMode ? 'text-zinc-500' : 'text-slate-400'}`} />
                    <input
                      type="text"
                      value={todayBookingSearch}
                      onChange={(e) => setTodayBookingSearch(e.target.value)}
                      placeholder="Search today's bookings..."
                      className={`block w-full pl-9 pr-3 py-2 rounded-lg text-[10px] focus:outline-none transition-colors ${theme.input}`}
                    />
                  </div>
                </div>

                <div className="w-full overflow-x-auto rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-sm">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-zinc-50 dark:bg-zinc-800/60 border-b border-zinc-200 dark:border-zinc-800 text-left text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                        <th className="px-6 py-4">Guest Name</th>
                        <th className="px-6 py-4">Room #</th>
                        <th className="px-6 py-4">Action Type</th>
                        <th className="px-6 py-4">Status</th>
                        <th className="px-6 py-4">Quick Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/60">
                      {(() => {
                        const userProfile = {
                          ...currentUser,
                          assignedBranch: currentUser.branch || 'Annex'
                        };

                        const branchFiltered = bookings.map(b => ({
                          ...b,
                          assignedBranch: b.branch
                        })).filter(b => {
                          if (userProfile.role === 'Receptionist') {
                            return b.assignedBranch === userProfile.assignedBranch;
                          }
                          return true;
                        });

                        const today = new Date();
                        today.setHours(0, 0, 0, 0);
                        
                        const tomorrow = new Date(today);
                        tomorrow.setDate(tomorrow.getDate() + 1);

                        const todaysCheckIns = branchFiltered.filter(b => {
                          const checkInDate = (b.checkInDate as any)?.seconds ? new Date((b.checkInDate as any).seconds * 1000) : new Date(b.checkInDate);
                          return checkInDate >= today && checkInDate < tomorrow && b.status !== 'checked_out' && b.status !== 'CheckedOut';
                        });

                        const todaysCheckOuts = branchFiltered.filter(b => {
                          if (b.status === 'CheckedOut' || b.status === 'checked_out') {
                            if (!b.actualCheckOutDate) return false;
                            const actualCheckOut = (b.actualCheckOutDate as any)?.seconds ? new Date((b.actualCheckOutDate as any).seconds * 1000) : new Date(b.actualCheckOutDate);
                            return actualCheckOut >= today && actualCheckOut < tomorrow;
                          } else {
                            const checkOutDate = (b.checkOutDate as any)?.seconds ? new Date((b.checkOutDate as any).seconds * 1000) : new Date(b.checkOutDate);
                            return checkOutDate >= today && checkOutDate < tomorrow;
                          }
                        });

                        const dateFiltered: Array<Booking & { isArrival: boolean }> = [];
                        todaysCheckIns.forEach(b => {
                          dateFiltered.push({ ...b, isArrival: true });
                        });
                        todaysCheckOuts.forEach(b => {
                          if (!dateFiltered.some(item => item.id === b.id)) {
                            dateFiltered.push({ ...b, isArrival: false });
                          }
                        });

                        const todaysBookings = dateFiltered.filter(b => {
                          const query = todayBookingSearch.toLowerCase().trim();
                          if (!query) return true;
                          return (
                            b.guestName.toLowerCase().includes(query) ||
                            b.roomNumber.toLowerCase().includes(query)
                          );
                        });

                        if (todaysBookings.length === 0) {
                          return (
                            <tr>
                              <td colSpan={5} className="py-16 text-center px-6">
                                <div className="flex flex-col items-center justify-center">
                                  <div className={`w-16 h-16 rounded-full flex items-center justify-center mb-4 ${isDarkMode ? 'bg-zinc-900/50 text-zinc-600' : 'bg-slate-50 text-slate-300'}`}>
                                    <Clock className="w-8 h-8" />
                                  </div>
                                  <h4 className={`text-sm font-bold mb-1 ${isDarkMode ? 'text-zinc-300' : 'text-slate-700'}`}>No Activity Today</h4>
                                  <p className="text-xs max-w-xs mx-auto text-zinc-500 dark:text-zinc-400">
                                    There are no expected check-ins or check-outs matching your search for today.
                                  </p>
                                </div>
                              </td>
                            </tr>
                          );
                        }

                        return todaysBookings.map((b) => {
                          const isArrival = b.isArrival;
                          return (
                            <tr key={b.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors">
                              <td className="px-6 py-4 text-sm text-zinc-900 dark:text-zinc-100 font-medium border-b border-zinc-100 dark:border-zinc-800/60">
                                <div className="font-bold">{b.guestName}</div>
                                <div className="text-zinc-500 dark:text-zinc-400 font-normal mt-0.5">{b.guestContact}</div>
                              </td>
                              <td className="px-6 py-4 text-sm text-zinc-900 dark:text-zinc-100 font-medium border-b border-zinc-100 dark:border-zinc-800/60 font-mono">
                                Room {b.roomNumber}
                              </td>
                              <td className="px-6 py-4 text-sm text-zinc-900 dark:text-zinc-100 font-medium border-b border-zinc-100 dark:border-zinc-800/60">
                                {isArrival ? (
                                  <span className="bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border border-emerald-200/60 dark:border-emerald-800/30 px-2.5 py-1 rounded-md text-xs font-medium inline-block">
                                    Check-In Today
                                  </span>
                                ) : (
                                  <span className="bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 border border-amber-200/60 dark:border-amber-800/30 px-2.5 py-1 rounded-md text-xs font-medium inline-block">
                                    Check-Out Today
                                  </span>
                                )}
                              </td>
                              <td className="px-6 py-4 text-sm text-zinc-900 dark:text-zinc-100 font-medium border-b border-zinc-100 dark:border-zinc-800/60">
                                <span className={`px-2 py-0.5 rounded text-[10px] font-bold font-mono border uppercase tracking-wider inline-block ${
                                  b.status === 'CheckedIn'
                                    ? 'bg-blue-500/10 text-blue-400 border-blue-500/20'
                                    : b.status === 'CheckedOut'
                                    ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20'
                                    : 'bg-red-500/10 text-red-500 border-red-500/20'
                                }`}>
                                  {b.status === 'CheckedIn' ? 'Checked In' : b.status === 'CheckedOut' ? 'Checked Out' : b.status}
                                </span>
                              </td>
                              <td className="px-6 py-4 text-sm text-zinc-900 dark:text-zinc-100 font-medium border-b border-zinc-100 dark:border-zinc-800/60">
                                <div className="flex gap-2">
                                  {b.status === 'CheckedIn' ? (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const r = rooms.find(room => room.id === b.roomId);
                                        if (r) {
                                          handleOpenInvoice(r);
                                        } else {
                                          setSelectedBooking(b);
                                          setCheckoutSuccess(false);
                                          setShowInvoiceModal(true);
                                        }
                                      }}
                                      className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-lg shadow-sm transition-colors cursor-pointer whitespace-nowrap"
                                    >
                                      Process Clearance
                                    </button>
                                  ) : b.status === 'CheckedOut' ? (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setInvoiceBooking(b);
                                        setInvoiceType('CheckOut');
                                        setShowPrintInvoiceModal(true);
                                      }}
                                      className="px-3 py-1.5 bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-200 text-xs font-bold rounded-lg shadow-sm transition-colors cursor-pointer whitespace-nowrap"
                                    >
                                      View Invoice
                                    </button>
                                  ) : (
                                    <span className="text-zinc-400 dark:text-zinc-550 text-xs font-normal">No Action</span>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        });
                      })()}
                    </tbody>
                  </table>
                </div>
              </div>
            </motion.div>
          )}

          {activeTab === 'history' && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className={`border rounded-3xl p-6 space-y-6 transition-colors ${
                theme.card
              }`}
            >
              <div>
                <h2 className={`text-sm font-mono uppercase tracking-widest ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>
                  Guest Booking History
                </h2>
                <p className={`text-[11px] mt-0.5 ${isDarkMode ? 'text-zinc-550' : 'text-slate-450'}`}>
                  Complete list of reservations, past checkout histories, and active guest logs for Nabslodge {branch}.
                </p>
              </div>

              {/* Search & Filter Bar for booking history */}
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <div className="relative md:col-span-2 flex gap-2">
                  <div className="relative flex-1">
                    <Search className={`w-4 h-4 absolute left-3.5 top-3.5 ${isDarkMode ? 'text-zinc-600' : 'text-slate-400'}`} />
                    <input
                      type="text"
                      value={historySearch}
                      onChange={(e) => setHistorySearch(e.target.value)}
                      placeholder="Search guest, contact, or room..."
                      className={`block w-full pl-10 pr-3 py-2.5 rounded-xl text-xs focus:outline-none transition-colors ${theme.input}`}
                    />
                  </div>
                  {(historySearch || historyStatusFilter !== 'All' || historyPaymentFilter !== 'All' || historyStartDate || historyEndDate) && (
                    <button
                      type="button"
                      onClick={() => {
                        setHistorySearch('');
                        setHistoryStatusFilter('All');
                        setHistoryPaymentFilter('All');
                        setHistoryStartDate('');
                        setHistoryEndDate('');
                      }}
                      className="px-4 py-2.5 bg-rose-500 hover:bg-rose-600 text-white font-bold text-xs rounded-xl transition-all flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      Reset
                    </button>
                  )}
                </div>

                <div>
                  <select
                    value={historyStatusFilter}
                    onChange={(e) => setHistoryStatusFilter(e.target.value as any)}
                    className={`block w-full px-3.5 py-2.5 rounded-xl text-xs focus:outline-none transition-colors ${theme.input}`}
                  >
                    <option value="All">All Check-In Statuses</option>
                    <option value="CheckedIn">Active (Checked In)</option>
                    <option value="CheckedOut">Completed (Checked Out)</option>
                    <option value="Cancelled">Cancelled</option>
                  </select>
                </div>

                <div>
                  <select
                    value={historyPaymentFilter}
                    onChange={(e) => setHistoryPaymentFilter(e.target.value as any)}
                    className={`block w-full px-3.5 py-2.5 rounded-xl text-xs focus:outline-none transition-colors ${theme.input}`}
                  >
                    <option value="All">All Payment Statuses</option>
                    <option value="Paid">Paid</option>
                    <option value="Partial">Partial</option>
                    <option value="Unpaid">Unpaid</option>
                  </select>
                </div>
              </div>

              {/* Date Filters */}
              <DateRangePicker
                startDate={historyStartDate}
                endDate={historyEndDate}
                onChangeStart={setHistoryStartDate}
                onChangeEnd={setHistoryEndDate}
                onClear={() => {
                  setHistoryStartDate('');
                  setHistoryEndDate('');
                }}
                isDarkMode={isDarkMode}
              />

              {/* Booking History Table */}
              <div className={`overflow-x-auto border rounded-2xl ${theme.tableContainer}`}>
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className={`border-b font-mono uppercase tracking-wider text-[10px] ${
                      theme.tableHeader
                    }`}>
                      <th className="p-4 font-bold">Booking Ref</th>
                      <th className="p-4 font-bold">Guest Info</th>
                      <th className="p-4 font-bold">Room</th>
                      <th className="p-4 font-bold">Duration</th>
                      <th className="p-4 font-bold">Check-In Status</th>
                      <th className="p-4 font-bold">Billing</th>
                      <th className="p-4 font-bold">Processed By</th>
                      
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-zinc-850">
                    {(() => {
                      const filteredBookings = bookings
                        .filter(b => historyStatusFilter === 'All' || b.status === historyStatusFilter)
                        .filter(b => historyPaymentFilter === 'All' || b.paymentStatus === historyPaymentFilter)
                        .filter(b => {
                          if (historyStartDate) {
                            const bEnd = b.checkOutDate.substring(0, 10);
                            if (bEnd < historyStartDate) return false;
                          }
                          if (historyEndDate) {
                            const bStart = b.checkInDate.substring(0, 10);
                            if (bStart > historyEndDate) return false;
                          }
                          return true;
                        })
                        .filter(b => {
                          const query = historySearch.replace(/[^\w\d]/g, '').toLowerCase().trim();
                          if (!query) return true;
                          const cleanName = b.guestName.replace(/[^\w\d]/g, '').toLowerCase();
                          const cleanContact = b.guestContact.replace(/[^\w\d]/g, '').toLowerCase();
                          const cleanRoom = b.roomNumber.replace(/[^\w\d]/g, '').toLowerCase();
                          return (
                            cleanName.includes(query) ||
                            cleanContact.includes(query) ||
                            cleanRoom.includes(query)
                          );
                        });

                      if (filteredBookings.length === 0) {
                        return (
                          <tr>
                            <td colSpan={8} className="py-16 text-center">
                              <div className="flex flex-col items-center justify-center">
                                <div className={`w-16 h-16 rounded-full flex items-center justify-center mb-4 ${isDarkMode ? 'bg-zinc-900/50 text-zinc-600' : 'bg-slate-50 text-slate-300'}`}>
                                  <Search className="w-8 h-8" />
                                </div>
                                <h4 className={`text-sm font-bold mb-1 ${isDarkMode ? 'text-zinc-300' : 'text-slate-700'}`}>No Booking History</h4>
                                <p className={`text-xs max-w-sm mx-auto ${isDarkMode ? 'text-zinc-550' : 'text-slate-500'}`}>
                                  No bookings match your current search or filters for Nabslodge {branch}.
                                </p>
                              </div>
                            </td>
                          </tr>
                        );
                      }

                      return filteredBookings.map((b) => (
                        <tr key={b.id} className={`transition-colors ${theme.tableRowHover}`}>
                          <td className="p-4 font-mono text-zinc-900 dark:text-zinc-50 tracking-wider font-bold text-xs">
                            #{b.id.substring(5, 11).toUpperCase() || b.id}
                          </td>
                          <td className="p-4 font-mono text-zinc-900 dark:text-zinc-50 tracking-wider font-bold text-xs">
                            <button
                              onClick={() => {
                                setSelectedGuestName(b.guestName);
                                setShowGuestModal(true);
                              }}
                              className="font-mono text-zinc-900 dark:text-zinc-50 tracking-wider font-bold text-xs hover:text-blue-500 dark:hover:text-blue-400 text-left transition-colors cursor-pointer"
                            >
                              {b.guestName}
                            </button>
                            <div className="text-[10px] text-zinc-500 dark:text-zinc-500 font-normal mt-0.5">{b.guestContact}</div>
                          </td>
                          <td className="p-4 font-mono text-zinc-900 dark:text-zinc-50 tracking-wider font-bold text-xs">Room {b.roomNumber}</td>
                          <td className="p-4 font-mono text-zinc-900 dark:text-zinc-50 tracking-wider font-bold text-xs">
                            <div className="font-mono text-zinc-900 dark:text-zinc-50 tracking-wider font-bold text-xs">
                              In: {b.checkInDate}
                            </div>
                            <div className="font-mono text-zinc-500 dark:text-zinc-500 font-normal mt-0.5">
                              Out: {b.checkOutDate}
                            </div>
                          </td>
                          <td className="p-4 font-mono text-zinc-900 dark:text-zinc-50 tracking-wider font-bold text-xs">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold font-mono border uppercase tracking-wider ${
                              b.status === 'CheckedIn'
                                ? 'bg-blue-500/10 text-blue-400 border-blue-500/20'
                                : b.status === 'CheckedOut'
                                ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20'
                                : 'bg-red-500/10 text-red-500 border-red-500/20'
                            }`}>
                              {b.status === 'CheckedIn' ? 'Checked In' : b.status === 'CheckedOut' ? 'Checked Out' : 'Cancelled'}
                            </span>
                          </td>
                          <td className="p-4 font-mono text-zinc-900 dark:text-zinc-50 tracking-wider font-bold text-xs">
                            <div className="font-mono text-zinc-900 dark:text-zinc-50 tracking-wider font-bold text-xs">GH₵{b.totalPrice.toFixed(2)}</div>
                            <span className={`inline-block px-1.5 py-0.2 rounded text-[9px] font-bold font-mono uppercase mt-1 ${
                              b.paymentStatus === 'Paid'
                                ? 'bg-emerald-500/10 text-emerald-400'
                                : b.paymentStatus === 'Partial'
                                ? 'bg-blue-500/10 text-blue-400'
                                : 'bg-red-500/10 text-red-400'
                            }`}>
                              {b.paymentStatus}
                            </span>
                          </td>
                          <td className="p-4 font-mono text-zinc-900 dark:text-zinc-50 tracking-wider font-bold text-xs">
                            {currentUser.name || 'fawzi'}
                          </td>
                        </tr>
                      ));
                    })()}
                  </tbody>
                </table>
              </div>

              {/* Developer Attribution Banner statically inside Booking History Layout */}
              <div className="pt-4 border-t border-zinc-150 dark:border-zinc-800/60 text-center">
                <span className={`text-[10px] font-mono tracking-wider ${isDarkMode ? 'text-zinc-500' : 'text-slate-400'}`}>
                  Web app developed by SUALAH TELLEM (0553189032)
                </span>
              </div>
            </motion.div>
          )}

          {activeTab === 'activityLedger' && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-6 flex-1 w-full"
            >
              <WalkInActivityLedger currentUser={currentUser} isDarkMode={isDarkMode} branch={branch} activityCatalog={activityCatalog} />
            </motion.div>
          )}

        </div>

        {/* Right Side: Shift logs and shift guidelines */}
        <div className="lg:col-span-1 h-full">
          {/* Active Shift Guidelines */}
          <div className="bg-slate-900/80 dark:bg-slate-900 border border-gray-800 p-6 rounded-xl shadow-lg w-full h-full flex flex-col justify-between">
            <div className="space-y-3.5">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-blue-400" />
                <h3 className="font-bold text-xs font-mono uppercase tracking-widest text-white">Shift Protocol</h3>
              </div>
              
              <p className="text-xs leading-relaxed text-zinc-400">
                You are logged in as <strong className="text-zinc-200">{currentUser.name}</strong> at <strong className="text-zinc-200">Nabslodge {branch}</strong>. Under strict role constraints:
              </p>

              <ul className="space-y-2 text-[11px] text-zinc-400">
                <li className="flex gap-2">
                  <span className="font-bold text-blue-400">•</span>
                  <span>You can only access Nabslodge {branch} data.</span>
                </li>
                <li className="flex gap-2">
                  <span className="font-bold text-blue-400">•</span>
                  <span>Every guest check-in & checkout is tracked under your profile name.</span>
                </li>
                <li className="flex gap-2">
                  <span className="font-bold text-blue-400">•</span>
                  <span>Room configuration modifications can only be requested from the GM.</span>
                </li>
              </ul>
            </div>
            
            <div className="text-right pt-4 border-t border-gray-800 mt-4">
              <span className="text-[9px] font-mono tracking-widest text-zinc-500 uppercase">Secure Operator Node</span>
            </div>
          </div>
        </div>

          {/* BRANDING FOOTER */}
          <div className="text-center py-6 border-t border-zinc-200/60 dark:border-zinc-800/60 mt-auto w-full">
            <span className={`text-[10px] font-mono tracking-wider ${isDarkMode ? 'text-zinc-500' : 'text-slate-400'}`}>
              Web app developed by SUALAH TELLEM (0553189032)
            </span>
          </div>

        </div>
      </main>

      {/* --- GUEST BOOKING MODAL & AIRTIGHT STATE MACHINE ENGINE --- */}
      <AnimatePresence>
        {showBookingModal && selectedRoom && (
          <div className="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-50 backdrop-blur-sm">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className={`border rounded-3xl p-6 w-full max-w-md shadow-2xl relative max-h-[90vh] overflow-y-auto scrollbar-thin scroll-smooth ${
                isDarkMode ? 'bg-zinc-900 border-zinc-800 text-white' : 'bg-white border-slate-200 text-slate-900'
              }`}
            >
              <button
                onClick={() => setShowBookingModal(false)}
                className={`absolute top-5 right-5 p-1.5 rounded-lg transition-all cursor-pointer ${
                  isDarkMode ? 'hover:bg-zinc-800 text-zinc-400 hover:text-white' : 'hover:bg-slate-100 text-slate-500 hover:text-slate-800'
                }`}
              >
                <X className="w-4 h-4" />
              </button>

              <div className="mb-4">
                <span className="text-[10px] font-mono tracking-wider text-blue-500 uppercase font-bold">
                  Nabslodge Booking Engine V2
                </span>
                <h3 className="text-lg font-bold">
                  Room {selectedRoom.roomNumber} Console
                </h3>
                <p className={`text-[11px] ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>
                  Type: {selectedRoom.roomType} • Status: {selectedRoom.status}
                </p>
              </div>

              {/* STAGE PROCESS PROGRESS TRACKER */}
              <div className="grid grid-cols-4 gap-1 mb-6 border-b pb-4 border-zinc-150 dark:border-zinc-800 text-[10px] font-mono text-center">
                <div className={`p-1.5 rounded-md ${getStateMachineStep() === 'vacant' ? 'bg-blue-500/10 text-blue-500 border border-blue-500/30 font-bold' : 'bg-emerald-500/10 text-emerald-500/70 border border-emerald-500/20'}`}>
                  1. HOLD
                </div>
                <div className={`p-1.5 rounded-md ${getStateMachineStep() === 'locked' ? 'bg-blue-500/10 text-blue-500 border border-blue-500/30 font-bold' : getStateMachineStep() === 'vacant' ? 'bg-zinc-100 dark:bg-zinc-950 text-zinc-400 border border-transparent' : 'bg-emerald-500/10 text-emerald-500/70 border border-emerald-500/20'}`}>
                  2. INTAKE
                </div>
                <div className={`p-1.5 rounded-md ${getStateMachineStep() === 'checking_in' ? 'bg-blue-500/10 text-blue-500 border border-blue-500/30 font-bold' : getStateMachineStep() === 'vacant' || getStateMachineStep() === 'locked' ? 'bg-zinc-100 dark:bg-zinc-950 text-zinc-400 border border-transparent' : 'bg-emerald-500/10 text-emerald-500/70 border border-emerald-500/20'}`}>
                  3. RECONCILE
                </div>
                <div className={`p-1.5 rounded-md ${getStateMachineStep() === 'paid' ? 'bg-blue-500/10 text-blue-500 border border-blue-500/30 font-bold' : 'bg-zinc-100 dark:bg-zinc-950 text-zinc-400 border border-transparent'}`}>
                  4. RELEASE
                </div>
              </div>

              {/* STEP 1: VACANT / LOCK STAY */}
              {getStateMachineStep() === 'vacant' && (
                <div className="space-y-4 text-xs">
                  <div className="p-3.5 bg-blue-500/5 border border-blue-500/15 rounded-2xl">
                    <span className="font-bold text-blue-500 block mb-1 font-mono uppercase tracking-wider text-[11px]">Step 1: Lock Stay (Hold Room)</span>
                    <p className={`text-[11px] leading-relaxed ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>
                      Instantly holds this room across all receptionist terminals to avoid race conditions.
                    </p>
                  </div>

                  <div>
                    <label className={`block text-xs font-mono uppercase tracking-wider mb-1.5 ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>
                      Lead Guest Name (Hold Placeholder) *
                    </label>
                    <input
                      type="text"
                      required
                      value={guestName}
                      onChange={(e) => setGuestName(e.target.value)}
                      placeholder="e.g. Sualah Tellem"
                      className={`block w-full px-3.5 py-2.5 rounded-xl text-xs focus:outline-none transition-colors ${theme.input}`}
                    />
                  </div>

                  <div>
                    <label className={`block text-xs font-mono uppercase tracking-wider mb-1.5 ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>
                      Contact Phone Number *
                    </label>
                    <input
                      type="text"
                      required
                      value={guestContact}
                      onChange={(e) => setGuestContact(e.target.value)}
                      placeholder="e.g. 0245556789"
                      className={`block w-full px-3.5 py-2.5 rounded-xl text-xs focus:outline-none font-mono transition-colors ${theme.input}`}
                    />
                  </div>

                  <div>
                    <label className={`block text-xs font-mono uppercase tracking-wider mb-1.5 ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>
                      Email Address (Optional)
                    </label>
                    <input
                      type="email"
                      value={guestEmail}
                      onChange={(e) => setGuestEmail(e.target.value)}
                      placeholder="e.g. guest@example.com"
                      className={`block w-full px-3.5 py-2.5 rounded-xl text-xs focus:outline-none transition-colors ${theme.input}`}
                    />
                  </div>

                  <div className="relative">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-zinc-400 mb-1.5 font-bold">
                          Check-In Date & Time *
                        </label>
                        <button
                          type="button"
                          onClick={() => setShowBookingCalendarPopover(!showBookingCalendarPopover)}
                          className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs text-left cursor-pointer focus:outline-none transition-colors border ${
                            showBookingCalendarPopover ? 'border-blue-500 ring-2 ring-blue-500/10' : 'border-zinc-200 dark:border-zinc-800'
                          } ${theme.input}`}
                        >
                          <span className={checkInDate ? "" : "text-zinc-400 dark:text-zinc-550"}>
                            {checkInDate ? formatReadableDateTime(checkInDate) : "Select check-in date"}
                          </span>
                          <Calendar className="w-4 h-4 text-zinc-400" />
                        </button>
                      </div>

                      <div>
                        <label className="block text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-zinc-400 mb-1.5 font-bold">
                          Check-Out Date & Time *
                        </label>
                        <button
                          type="button"
                          onClick={() => setShowBookingCalendarPopover(!showBookingCalendarPopover)}
                          className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs text-left cursor-pointer focus:outline-none transition-colors border ${
                            showBookingCalendarPopover ? 'border-blue-500 ring-2 ring-blue-500/10' : 'border-zinc-200 dark:border-zinc-800'
                          } ${theme.input}`}
                        >
                          <span className={checkOutDate ? "" : "text-zinc-400 dark:text-zinc-550"}>
                            {checkOutDate ? formatReadableDateTime(checkOutDate) : "Select check-out date"}
                          </span>
                          <Calendar className="w-4 h-4 text-zinc-400" />
                        </button>
                      </div>
                    </div>

                    {showBookingCalendarPopover && (
                      <div className="fixed inset-0 z-50 flex items-center justify-center pointer-events-auto">
                        <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setShowBookingCalendarPopover(false)} />
                        
                        <div className="relative z-50 w-[95%] max-w-sm rounded-2xl p-4 shadow-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-4 animate-in fade-in zoom-in-95 duration-150">
                          <div className="flex justify-between items-center pb-2 border-b border-zinc-100 dark:border-zinc-800">
                            <div className="text-[10px] font-semibold text-zinc-500 dark:text-zinc-400">
                              <span className="text-emerald-500 font-bold">✓ Showing live room availability</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => setShowBookingCalendarPopover(false)}
                              className="px-2 py-1 text-[10px] font-bold text-zinc-500 dark:text-zinc-400 hover:text-blue-500 border border-zinc-200 dark:border-zinc-800 rounded-lg hover:border-blue-500 transition-colors cursor-pointer"
                            >
                              Done
                            </button>
                          </div>

                          <RoomBookingCalendar
                            roomId={selectedRoom?.id || ""}
                            bookings={bookings}
                            checkInDate={checkInDate}
                            checkOutDate={checkOutDate}
                            onDatesChange={(inDate, outDate) => {
                              let finalIn = inDate;
                              let finalOut = outDate;
                              
                              if (inDate) {
                                finalIn = `${inDate.split('T')[0]}T${globalCheckInTime}`;
                              }
                              if (outDate) {
                                finalOut = `${outDate.split('T')[0]}T${globalCheckOutTime}`;
                              }

                              setCheckInDate(finalIn);
                              setCheckOutDate(finalOut);
                            }}
                            isDarkMode={isDarkMode}
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Occasion Booking & Guest Count */}
                  {(selectedRoom.roomType === '2 Bedroom Apartment' || selectedRoom.roomType === '3 Bedroom Apartment') ? (
                    <div className={`p-4 rounded-2xl border ${isDarkMode ? 'bg-zinc-950 border-zinc-800' : 'bg-slate-50 border-slate-200'} space-y-4`}>
                      <div className="flex items-center justify-between">
                        <div className="pr-4">
                          <span className={`text-xs font-bold block ${isDarkMode ? 'text-zinc-100' : 'text-slate-800'}`}>Occasion Booking Mode</span>
                          <span className={`text-[10px] block leading-normal ${isDarkMode ? 'text-zinc-500' : 'text-slate-500'} mt-0.5`}>
                            Weddings, parties, or gatherings (Premium rates apply).
                          </span>
                        </div>
                        <input
                          type="checkbox"
                          checked={bookingIsOccasion}
                          onChange={(e) => {
                            setBookingIsOccasion(e.target.checked);
                            setBookingGuestCount('1');
                          }}
                          className="w-4.5 h-4.5 rounded-lg text-blue-600 border-zinc-300 dark:border-zinc-700 focus:ring-blue-500 cursor-pointer shrink-0"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label className={`block text-[10px] font-mono uppercase tracking-wider font-bold ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>
                          Number of Guests (Max {bookingIsOccasion ? (selectedRoom.occasionBookingMaxGuests || 8) : (selectedRoom.normalBookingMaxGuests || 4)})
                        </label>
                        <select
                          value={bookingGuestCount}
                          onChange={(e) => setBookingGuestCount(e.target.value)}
                          className={`block w-full px-3 py-2.5 rounded-xl text-xs focus:outline-none font-mono transition-colors ${theme.input}`}
                        >
                          {Array.from(
                            { length: bookingIsOccasion ? (selectedRoom.occasionBookingMaxGuests || 8) : (selectedRoom.normalBookingMaxGuests || 4) },
                            (_, i) => (i + 1).toString()
                          ).map(num => (
                            <option key={num} value={num}>{num} {num === '1' ? 'Guest' : 'Guests'}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <label className={`block text-xs font-mono uppercase tracking-wider ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>
                        Number of Guests (Max {selectedRoom.maxGuests || 2})
                      </label>
                      <select
                        value={bookingGuestCount}
                        onChange={(e) => setBookingGuestCount(e.target.value)}
                        className={`block w-full px-3 py-2.5 rounded-xl text-xs focus:outline-none font-mono transition-colors ${theme.input}`}
                      >
                        {Array.from({ length: selectedRoom.maxGuests || 2 }, (_, i) => (i + 1).toString()).map(num => (
                          <option key={num} value={num}>{num} {num === '1' ? 'Guest' : 'Guests'}</option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Pricing summary */}
                  {(() => {
                    const checkInDateParsed = checkInDate ? new Date(`${checkInDate.split('T')[0]}T${globalCheckInTime}`) : null;
                    const checkOutDateParsed = checkOutDate ? new Date(`${checkOutDate.split('T')[0]}T${globalCheckOutTime}`) : null;
                    if (checkInDateParsed && checkOutDateParsed && checkOutDateParsed > checkInDateParsed) {
                      const days = Math.ceil((checkOutDateParsed.getTime() - checkInDateParsed.getTime()) / (1000 * 60 * 60 * 24));
                      let baseRate = selectedRoom.price;
                      if (selectedRoom.roomType === '2 Bedroom Apartment' || selectedRoom.roomType === '3 Bedroom Apartment') {
                        baseRate = bookingIsOccasion 
                          ? (selectedRoom.occasionBookingPrice || 1000) 
                          : (selectedRoom.normalBookingPrice || 600);
                      }
                      const totalCost = baseRate * days;
                      return (
                        <div className={`p-4 rounded-2xl border font-mono text-[11px] space-y-2 ${isDarkMode ? 'bg-zinc-950 border-zinc-850 text-zinc-300' : 'bg-slate-50 border-slate-200 text-slate-700'}`}>
                          <div className="flex justify-between font-sans text-xs font-bold pb-1.5 border-b border-dashed border-zinc-200 dark:border-zinc-800">
                            <span>Rate Calculation Summary</span>
                            <span className="text-blue-500">GH₵{baseRate.toFixed(2)}/night</span>
                          </div>
                          <div className="flex justify-between">
                            <span>Duration (Nights):</span>
                            <span>x {days}</span>
                          </div>
                          <div className="flex justify-between font-bold text-zinc-950 dark:text-white">
                            <span>Total Stay Invoice:</span>
                            <span>GH₵{totalCost.toFixed(2)}</span>
                          </div>
                        </div>
                      );
                    }
                    return null;
                  })()}

                  <div className="flex gap-3 pt-4">
                    <button
                      type="button"
                      onClick={() => setShowBookingModal(false)}
                      className={`flex-1 py-2.5 rounded-xl font-bold text-xs transition-all cursor-pointer ${
                        isDarkMode ? 'bg-zinc-950 hover:bg-zinc-850 border border-zinc-850 text-zinc-400' : 'bg-white hover:bg-slate-50 border border-slate-200 text-slate-600 shadow-xs'
                      }`}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={isCheckingIn}
                      onClick={handleLockStay}
                      className="flex-1 py-2.5 bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white font-bold rounded-xl text-xs transition-all cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      {isCheckingIn ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        'Lock Stay (Hold Room)'
                      )}
                    </button>
                  </div>
                </div>
              )}

              {/* STEP 2: LOCKED / INITIATE CHECK-IN */}
              {getStateMachineStep() === 'locked' && (
                <div className="space-y-4 text-xs">
                  <div className="p-3.5 bg-amber-500/5 border border-amber-500/15 rounded-2xl">
                    <span className="font-bold text-amber-500 block mb-1 font-mono uppercase tracking-wider text-[11px]">Step 2: Initiate Check-In</span>
                    <p className={`text-[11px] leading-relaxed ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>
                      Complete Lead Guest registration and verified identification check to proceed.
                    </p>
                  </div>

                  <div>
                    <label className={`block text-xs font-mono uppercase tracking-wider mb-1.5 ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>
                      Verified Guest Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={guestName}
                      onChange={(e) => setGuestName(e.target.value)}
                      placeholder="Enter verified full name"
                      className={`block w-full px-3.5 py-2.5 rounded-xl text-xs focus:outline-none transition-colors ${theme.input}`}
                    />
                  </div>

                  <div>
                    <label className={`block text-xs font-mono uppercase tracking-wider mb-1.5 ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>
                      Verified Contact Phone Number *
                    </label>
                    <input
                      type="text"
                      required
                      value={guestContact}
                      onChange={(e) => setGuestContact(e.target.value)}
                      placeholder="Enter phone number"
                      className={`block w-full px-3.5 py-2.5 rounded-xl text-xs focus:outline-none font-mono transition-colors ${theme.input}`}
                    />
                  </div>

                  <div>
                    <label className={`block text-xs font-mono uppercase tracking-wider mb-1.5 ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>
                      Email Address
                    </label>
                    <input
                      type="email"
                      value={guestEmail}
                      onChange={(e) => setGuestEmail(e.target.value)}
                      placeholder="guest@example.com"
                      className={`block w-full px-3.5 py-2.5 rounded-xl text-xs focus:outline-none transition-colors ${theme.input}`}
                    />
                  </div>

                  <div className="p-3.5 bg-zinc-50 dark:bg-zinc-950/60 rounded-2xl border border-zinc-200 dark:border-zinc-800 space-y-1.5 text-[11px]">
                    <span className="font-bold font-mono uppercase block text-zinc-400">Lock Meta:</span>
                    <div>Lock Holder: <strong className="text-zinc-100">{activeBooking?.receptionistName}</strong></div>
                    <div>Stay Period: <strong className="text-zinc-100">{activeBooking ? formatReadableDateTime(activeBooking.checkInDate) : ''} to {activeBooking ? formatReadableDateTime(activeBooking.checkOutDate) : ''}</strong></div>
                  </div>

                  <div className="flex gap-3 pt-4">
                    <button
                      type="button"
                      onClick={() => setShowBookingModal(false)}
                      className={`flex-1 py-2.5 rounded-xl font-bold text-xs transition-all cursor-pointer ${
                        isDarkMode ? 'bg-zinc-950 hover:bg-zinc-850 border border-zinc-850 text-zinc-400' : 'bg-white hover:bg-slate-50 border border-slate-200 text-slate-600 shadow-xs'
                      }`}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={isCheckingIn}
                      onClick={handleInitiateCheck}
                      className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-bold rounded-xl text-xs transition-all cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      {isCheckingIn ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        'Initiate Check-In'
                      )}
                    </button>
                  </div>
                </div>
              )}

              {/* STEP 3: CHECKING_IN / CONFIRM PAYMENT */}
              {getStateMachineStep() === 'checking_in' && (
                <div className="space-y-4 text-xs">
                  <div className="p-3.5 bg-emerald-500/5 border border-emerald-500/15 rounded-2xl">
                    <span className="font-bold text-emerald-500 block mb-1 font-mono uppercase tracking-wider text-[11px]">Step 3: Reconcile Finances</span>
                    <p className={`text-[11px] leading-relaxed ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>
                      Verify full stay payment. This will atomically log core stay funds to the revenue ledger.
                    </p>
                  </div>

                  <div className="p-4 rounded-2xl border font-mono text-[11px] space-y-2.5 bg-zinc-50 dark:bg-zinc-950/60 border-zinc-200 dark:border-zinc-800">
                    <div className="flex justify-between font-sans text-xs font-bold pb-1.5 border-b border-dashed border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-white">
                      <span>Registration Complete</span>
                      <span className="text-emerald-500">Verified ✓</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Guest Name:</span>
                      <span className="font-bold">{activeBooking?.guestName}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Guest Contact:</span>
                      <span className="font-bold">{activeBooking?.guestContact}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Lodge Branch:</span>
                      <span className="font-bold">{activeBooking?.lodgeBranch || activeBooking?.branch}</span>
                    </div>
                    <div className="flex justify-between border-t border-dashed border-zinc-200 dark:border-zinc-800 pt-1.5 font-sans font-extrabold text-xs text-zinc-900 dark:text-white">
                      <span>Total Invoice Balance:</span>
                      <span>GH₵{Number(activeBooking?.totalPrice || totalRate).toFixed(2)}</span>
                    </div>
                  </div>

                  <div className="flex gap-3 pt-4">
                    <button
                      type="button"
                      onClick={() => setShowBookingModal(false)}
                      className={`flex-1 py-2.5 rounded-xl font-bold text-xs transition-all cursor-pointer ${
                        isDarkMode ? 'bg-zinc-950 hover:bg-zinc-850 border border-zinc-850 text-zinc-400' : 'bg-white hover:bg-slate-50 border border-slate-200 text-slate-600 shadow-xs'
                      }`}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={isCheckingIn}
                      onClick={handleConfirmPaid}
                      className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold rounded-xl text-xs transition-all cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      {isCheckingIn ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        'Confirm Paid & Open Room'
                      )}
                    </button>
                  </div>
                </div>
              )}

              {/* STEP 4: PAID / COMPLETE CHECK-OUT */}
              {getStateMachineStep() === 'paid' && (
                <div className="space-y-4 text-xs">
                  <div className="p-3.5 bg-purple-500/5 border border-purple-500/15 rounded-2xl">
                    <span className="font-bold text-purple-500 block mb-1 font-mono uppercase tracking-wider text-[11px]">Step 4: Complete Check-Out</span>
                    <p className={`text-[11px] leading-relaxed ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>
                      Releases Room {selectedRoom.roomNumber}, resets status back to vacant, and logs optional extension fee.
                    </p>
                  </div>

                  <div className="p-4 rounded-2xl border font-mono text-[11px] space-y-2 bg-zinc-50 dark:bg-zinc-950/60 border-zinc-200 dark:border-zinc-800">
                    <div className="flex justify-between">
                      <span>Active Guest:</span>
                      <span className="font-bold">{activeBooking?.guestName}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Phone:</span>
                      <span className="font-bold font-mono">{activeBooking?.guestContact}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Invoice Paid:</span>
                      <span className="text-emerald-500 font-bold">GH₵{Number(activeBooking?.totalPrice || totalRate).toFixed(2)}</span>
                    </div>
                  </div>

                  <div>
                    <label className={`block text-xs font-mono uppercase tracking-wider mb-1.5 ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>
                      Extension Surcharge / Fee (Optional)
                    </label>
                    <input
                      type="number"
                      value={extensionFee || ''}
                      onChange={(e) => setExtensionFee(Number(e.target.value))}
                      placeholder="e.g. 150 (Leave blank or 0 if none)"
                      className={`block w-full px-3.5 py-2.5 rounded-xl text-xs focus:outline-none transition-colors font-mono ${theme.input}`}
                    />
                  </div>

                  <div className="flex gap-3 pt-4">
                    <button
                      type="button"
                      onClick={() => setShowBookingModal(false)}
                      className={`flex-1 py-2.5 rounded-xl font-bold text-xs transition-all cursor-pointer ${
                        isDarkMode ? 'bg-zinc-950 hover:bg-zinc-850 border border-zinc-850 text-zinc-400' : 'bg-white hover:bg-slate-50 border border-slate-200 text-slate-600 shadow-xs'
                      }`}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={isCheckingIn}
                      onClick={handleCheckOut}
                      className="flex-1 py-2.5 bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white font-bold rounded-xl text-xs transition-all cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      {isCheckingIn ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        'Complete Check-Out'
                      )}
                    </button>
                  </div>
                </div>
              )}

              {/* Developer Attribution Signature inside Console */}
              <div className="pt-4 mt-4 border-t border-dashed border-zinc-150 dark:border-zinc-800 text-center">
                <span className={`text-[9px] font-mono tracking-wider ${isDarkMode ? 'text-zinc-500' : 'text-slate-400'}`}>
                  Web app developed by SUALAH TELLEM (0553189032)
                </span>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* --- INVOICE CHECKOUT MODAL --- */}
      <AnimatePresence>
        {showInvoiceModal && selectedBooking && (
          <div className="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-50 backdrop-blur-sm">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className={`border rounded-3xl p-6 w-full max-w-md shadow-2xl relative max-h-[90vh] overflow-y-auto ${
                isDarkMode ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-slate-200'
              }`}
            >
              <button
                onClick={() => setShowInvoiceModal(false)}
                className={`absolute top-5 right-5 p-1.5 rounded-lg transition-all cursor-pointer ${
                  isDarkMode ? 'hover:bg-zinc-800 text-zinc-500 hover:text-white' : 'hover:bg-slate-100 text-slate-500 hover:text-slate-800'
                }`}
              >
                <X className="w-4 h-4" />
              </button>

              {checkoutSuccess ? (
                <div className="flex flex-col items-center justify-center text-center py-4">
                  <div className="w-12 h-12 bg-emerald-500/10 rounded-full flex items-center justify-center mb-3">
                    <CheckCircle className="w-6 h-6 text-emerald-500" />
                  </div>
                  <h3 className={`text-lg font-bold mb-1 ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>Checkout Complete</h3>
                  <p className={`text-xs mb-4 ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>
                    Room {selectedBooking.roomNumber} is now set to {checkoutNextStatus}.
                  </p>

                  {/* Beautiful Receipt Layout to render into PDF */}
                  <div 
                    id="checkout-receipt-card" 
                    className={`w-full border rounded-2xl p-5 mb-5 text-left font-sans space-y-4 border-dashed ${
                      isDarkMode ? 'bg-black border-zinc-850 text-zinc-100' : 'bg-white border-slate-300 text-slate-850'
                    }`}
                  >
                    <div className="text-center border-b pb-3 border-dashed border-zinc-800/20 dark:border-zinc-800">
                      <h4 className="text-xs font-black uppercase tracking-wider">NABSLODGE</h4>
                      <p className="text-[10px] text-zinc-500 font-mono mt-0.5">Official Guest Invoice & Checkout Folio</p>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
                      <div>
                        <span className="text-zinc-500 block text-[9px] uppercase">GUEST NAME</span>
                        <span className="font-bold">{selectedBooking.guestName}</span>
                      </div>
                      <div>
                        <span className="text-zinc-500 block text-[9px] uppercase">ROOM NUMBER</span>
                        <span className="font-bold">{selectedBooking.roomNumber} ({selectedBooking.branch} Branch)</span>
                      </div>
                      <div>
                        <span className="text-zinc-500 block text-[9px] uppercase">CHECK-IN</span>
                        <span className="font-bold">{selectedBooking.checkInDate}</span>
                      </div>
                      <div>
                        <span className="text-zinc-500 block text-[9px] uppercase">CHECK-OUT</span>
                        <span className="font-bold">{selectedBooking.checkOutDate}</span>
                      </div>
                    </div>

                    <div className="border-t border-b border-dashed py-3 border-zinc-800/20 dark:border-zinc-800 space-y-1.5 font-mono text-[11px]">
                      <div className="flex justify-between">
                        <span>Lodge Stay Charge</span>
                        <span>GH₵{selectedBooking.totalPrice.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between font-bold text-emerald-500">
                        <span>Total Paid & Cleared</span>
                        <span>GH₵{selectedBooking.totalPrice.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between text-zinc-500 text-[10px]">
                        <span>Payment Status</span>
                        <span>SUCCESS / FULLY COMPLETED</span>
                      </div>
                    </div>

                    <div className="text-center pt-2">
                      <p className="text-[9px] text-zinc-400">Thank you for staying with Nabslodge!</p>
                      <p className="text-[8px] text-zinc-500 font-mono mt-0.5">Receipt Ref: #{selectedBooking.id}</p>
                    </div>

                    <div className="mt-8 pt-4 border-t border-dashed border-zinc-200 text-center text-[10px] text-zinc-400 font-medium tracking-wide printable-footer">
                      Web app developed by SUALAH TELLEM (0553189032)
                    </div>
                  </div>
                  
                  <div className="flex flex-col w-full gap-2">
                    <div className="flex w-full gap-2">
                      <button
                        onClick={() => openPrintPreview({
                          elementId: 'checkout-receipt-card',
                          title: `Checkout Receipt - Room ${selectedBooking.roomNumber}`,
                          documentType: 'Receipt',
                          invoiceNum: selectedBooking.id,
                          guestName: selectedBooking.guestName,
                          roomNumber: selectedBooking.roomNumber,
                          checkInDate: selectedBooking.checkInDate,
                          checkOutDate: selectedBooking.checkOutDate,
                          numberOfNights: Math.max(1, Math.ceil(Math.abs(new Date(selectedBooking.checkOutDate).getTime() - new Date(selectedBooking.checkInDate).getTime()) / (1000 * 3600 * 24))),
                          totalPrice: selectedBooking.totalPrice,
                          paymentStatus: selectedBooking.paymentStatus || 'Paid',
                          bookingObj: selectedBooking
                        })}
                        className={`flex-1 py-2.5 font-bold rounded-xl text-xs transition-all cursor-pointer flex items-center justify-center gap-1.5 border ${
                          isDarkMode ? 'bg-zinc-800 hover:bg-zinc-700 text-white border-zinc-700' : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-300'
                        }`}
                      >
                        <Printer className="w-3.5 h-3.5" /> Print Receipt
                      </button>
                      <button
                        onClick={handleDownloadReceipt}
                        className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl text-xs transition-all cursor-pointer flex items-center justify-center gap-1.5 shadow-md shadow-blue-500/10"
                      >
                        <Receipt className="w-3.5 h-3.5" /> Save PDF
                      </button>
                    </div>
                    <button
                      onClick={() => setShowInvoiceModal(false)}
                      className={`w-full py-2.5 font-bold rounded-xl text-xs transition-all cursor-pointer ${
                        isDarkMode ? 'bg-zinc-800 hover:bg-zinc-700 text-white' : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                      }`}
                    >
                      Close Window
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className={`flex items-center gap-2 mb-1.5 ${isDarkMode ? 'text-blue-400' : 'text-blue-600'}`}>
                    <Receipt className="w-5 h-5" />
                    <h3 className={`text-lg font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                      Check-Out Invoice Folio
                    </h3>
                  </div>
                  <p className={`text-xs mb-4 ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>
                    Calculate total dues and clear guest occupancy.
                  </p>

                  {/* Guest Invoice Summary Card */}
                  <div className={`border rounded-2xl p-5 space-y-4 text-xs font-sans ${
                    isDarkMode ? 'bg-zinc-950 border-zinc-850' : 'bg-slate-50 border-slate-200'
                  }`}>
                    
                    <div className={`border-b pb-3 ${isDarkMode ? 'border-zinc-900' : 'border-slate-200'}`}>
                      <span className={`text-[10px] font-mono uppercase block ${isDarkMode ? 'text-zinc-500' : 'text-slate-400'}`}>GUEST</span>
                      <div className={`text-sm font-bold mt-0.5 ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>{selectedBooking.guestName}</div>
                      <span className={`text-[10px] font-mono mt-1 block ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>Contact: {selectedBooking.guestContact}</span>
                    </div>

                    <div className={`grid grid-cols-2 gap-4 border-b pb-3 ${isDarkMode ? 'border-zinc-900' : 'border-slate-200'}`}>
                      <div>
                        <span className={`text-[10px] font-mono uppercase block ${isDarkMode ? 'text-zinc-500' : 'text-slate-400'}`}>CHECK-IN</span>
                        <span className={`font-mono text-[11px] font-bold block mt-0.5 ${isDarkMode ? 'text-zinc-300' : 'text-slate-700'}`}>{selectedBooking.checkInDate}</span>
                      </div>
                      <div>
                        <span className={`text-[10px] font-mono uppercase block ${isDarkMode ? 'text-zinc-500' : 'text-slate-400'}`}>CHECK-OUT</span>
                        <span className={`font-mono text-[11px] font-bold block mt-0.5 ${isDarkMode ? 'text-zinc-300' : 'text-slate-700'}`}>{selectedBooking.checkOutDate}</span>
                      </div>
                    </div>

                    <div className={`space-y-2 border-b pb-3 font-mono ${isDarkMode ? 'border-zinc-900' : 'border-slate-200'}`}>
                      <div className="flex justify-between text-[11px]">
                        <span className={isDarkMode ? 'text-zinc-500' : 'text-slate-500'}>Room {selectedBooking.roomNumber} Rate</span>
                        <span className={isDarkMode ? 'text-zinc-300' : 'text-slate-700'}>GH₵{(selectedBooking.totalPrice / Math.ceil((new Date(selectedBooking.checkOutDate).getTime() - new Date(selectedBooking.checkInDate).getTime()) / (1000 * 60 * 60 * 24))).toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between text-[11px]">
                        <span className={isDarkMode ? 'text-zinc-500' : 'text-slate-500'}>Duration (Nights)</span>
                        <span className={isDarkMode ? 'text-zinc-300' : 'text-slate-700'}>x {Math.ceil((new Date(selectedBooking.checkOutDate).getTime() - new Date(selectedBooking.checkInDate).getTime()) / (1000 * 60 * 60 * 24))}</span>
                      </div>
                      <div className="flex justify-between text-[11px]">
                        <span className={isDarkMode ? 'text-zinc-500' : 'text-slate-500'}>Initial Payment ({selectedBooking.paymentStatus})</span>
                        <span className={`uppercase font-bold text-[10px] ${isDarkMode ? 'text-zinc-300' : 'text-slate-700'}`}>
                          GH₵{Number(selectedBooking.deposit ?? (selectedBooking.paymentStatus === 'Paid' ? selectedBooking.totalPrice : selectedBooking.paymentStatus === 'Partial' ? selectedBooking.totalPrice / 2 : 0)).toFixed(2)}
                        </span>
                      </div>
                      {applyLateCheckOutFee && (
                        <div className="flex justify-between text-[11px] text-amber-500 font-bold">
                          <span>Late Check-Out Fee</span>
                          <span>+ GH₵{lateCheckOutFee.toFixed(2)}</span>
                        </div>
                      )}
                    </div>

                    <div className="flex justify-between items-center pt-1 font-mono">
                      <span className={`text-xs font-sans font-semibold ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>Remaining Balance to Settle</span>
                      <span className="text-base font-black text-emerald-500">
                        GH₵{((selectedBooking.totalPrice + (applyLateCheckOutFee ? lateCheckOutFee : 0)) - Number(selectedBooking.deposit ?? (selectedBooking.paymentStatus === 'Paid' ? selectedBooking.totalPrice : selectedBooking.paymentStatus === 'Partial' ? selectedBooking.totalPrice / 2 : 0))).toFixed(2)}
                      </span>
                    </div>

                  </div>

                  {/* Late Check-Out Toggle Option */}
                  <div className={`p-4 rounded-2xl border ${isDarkMode ? 'bg-zinc-950 border-zinc-850' : 'bg-slate-50 border-slate-200'} mb-4`}>
                    <div className="flex items-center justify-between">
                      <div className="pr-4">
                        <span className={`text-xs font-bold block ${isDarkMode ? 'text-white' : 'text-slate-800'}`}>Apply Late Check-Out Fee</span>
                        <p className={`text-[10px] mt-0.5 leading-relaxed ${isDarkMode ? 'text-zinc-500' : 'text-slate-500'}`}>
                          Apply an operational late check-out fee of GH₵{lateCheckOutFee} if checkout is requested after {globalCheckOutTime}.
                        </p>
                      </div>
                      <input
                        type="checkbox"
                        checked={applyLateCheckOutFee}
                        onChange={(e) => setApplyLateCheckOutFee(e.target.checked)}
                        className="w-4 h-4 rounded border-zinc-350 dark:border-zinc-700 text-blue-600 focus:ring-blue-500 cursor-pointer"
                      />
                    </div>
                  </div>

                  {/* Secure Receipt declaration */}
                  <div className={`p-3 rounded-2xl flex gap-2.5 text-[11px] my-4 leading-normal ${
                    isDarkMode ? 'bg-emerald-950/30 border border-emerald-900/60 text-zinc-400' : 'bg-emerald-50 border border-emerald-100 text-slate-600'
                  }`}>
                    <CheckCircle className={`w-4 h-4 shrink-0 mt-0.5 ${isDarkMode ? 'text-emerald-400' : 'text-emerald-500'}`} />
                    <div>
                      <span className={`font-bold block mb-0.5 ${isDarkMode ? 'text-zinc-200' : 'text-slate-800'}`}>Clearing Occupancy Policy</span>
                      By clicking "Process checkout", you confirm that the total amount has been paid in full via cash/card/mobile money.
                    </div>
                  </div>

                  <div className="mb-4">
                    <label className={`block text-[10px] font-mono uppercase tracking-wider mb-1.5 font-bold ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>
                      Post-Checkout Room Status
                    </label>
                    <select
                      value={checkoutNextStatus}
                      onChange={(e) => setCheckoutNextStatus(e.target.value as RoomStatus)}
                      className={`block w-full px-3 py-2.5 rounded-xl text-xs focus:outline-none transition-colors ${theme.input}`}
                    >
                      <option value="Cleaning">Cleaning / Readying Needed</option>
                      <option value="Available">Available</option>
                      <option value="Maintenance">Under Maintenance</option>
                    </select>
                  </div>

                  <div className="flex gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => setShowInvoiceModal(false)}
                      className={`flex-1 py-2.5 rounded-xl font-bold text-xs transition-all cursor-pointer ${
                        isDarkMode 
                          ? 'bg-zinc-950 hover:bg-zinc-850 border border-zinc-800 text-zinc-400' 
                          : 'bg-white hover:bg-slate-50 border border-slate-200 text-slate-600 shadow-xs'
                      }`}
                    >
                      Cancel Checkout
                    </button>
                    <button
                      type="button"
                      disabled={isCheckingOut}
                      onClick={handleConfirmCheckout}
                      className={`flex-1 py-2.5 bg-emerald-500 text-white font-bold rounded-xl text-xs transition-all shadow-md shadow-emerald-500/20 ${
                        isCheckingOut ? 'opacity-60 cursor-not-allowed' : 'hover:bg-emerald-600 cursor-pointer'
                      }`}
                    >
                      {isCheckingOut ? 'Processing...' : 'Confirm Checkout & Paid'}
                    </button>
                  </div>
                </>
              )}

            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* --- BOOK FUTURE STAY MODAL --- */}
      <AnimatePresence>
        {showFutureStayModal && (
          <div className="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-50 backdrop-blur-sm">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className={`border rounded-3xl p-6 w-full max-w-md shadow-2xl relative max-h-[90vh] overflow-y-auto ${
                isDarkMode ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-slate-200'
              }`}
            >
              <button
                type="button"
                onClick={() => setShowFutureStayModal(false)}
                className={`absolute top-5 right-5 p-1.5 rounded-lg transition-all cursor-pointer ${
                  isDarkMode ? 'hover:bg-zinc-800 text-zinc-500 hover:text-white' : 'hover:bg-slate-100 text-slate-500 hover:text-slate-800'
                }`}
              >
                <X className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-2 mb-2">
                <Calendar className="w-5 h-5 text-blue-500" />
                <h3 className={`text-base font-extrabold tracking-tight ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                  Book Future Stay (Nights Locked)
                </h3>
              </div>
              <p className={`text-xs mb-4 ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>
                Reserve a future room in advance with a mandatory minimum 50% deposit.
              </p>

              <form onSubmit={handleBookFutureStaySubmit} className="space-y-4">
                <div>
                  <label className={`block text-[10px] font-mono uppercase tracking-wider mb-1 font-bold ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>
                    Guest Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="E.g., Kofi Annan"
                    value={futureGuestName}
                    onChange={(e) => setFutureGuestName(e.target.value)}
                    className={`block w-full px-3 py-2.5 rounded-xl text-xs focus:outline-none transition-colors border ${theme.input}`}
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={`block text-[10px] font-mono uppercase tracking-wider mb-1 font-bold ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>
                      Phone Number *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="0241234567"
                      value={futureGuestPhone}
                      onChange={(e) => setFutureGuestPhone(e.target.value)}
                      className={`block w-full px-3 py-2.5 rounded-xl text-xs focus:outline-none transition-colors border ${theme.input}`}
                    />
                  </div>
                  <div>
                    <label className={`block text-[10px] font-mono uppercase tracking-wider mb-1 font-bold ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>
                      Email (Optional)
                    </label>
                    <input
                      type="email"
                      placeholder="guest@domain.com"
                      value={futureGuestEmail}
                      onChange={(e) => setFutureGuestEmail(e.target.value)}
                      className={`block w-full px-3 py-2.5 rounded-xl text-xs focus:outline-none transition-colors border ${theme.input}`}
                    />
                  </div>
                </div>

                <div>
                  <label className={`block text-[10px] font-mono uppercase tracking-wider mb-1 font-bold ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>
                    Select Room *
                  </label>
                  <select
                    required
                    value={futureRoomId}
                    onChange={(e) => setFutureRoomId(e.target.value)}
                    className={`block w-full px-3 py-2.5 rounded-xl text-xs focus:outline-none transition-colors border ${theme.input}`}
                  >
                    <option value="">-- Choose Room --</option>
                    {rooms.map((rm) => (
                      <option key={rm.id} value={rm.id}>
                        Room {rm.roomNumber} - {rm.roomType} (GH₵{rm.price}/night)
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3 relative">
                  {/* Check-In Date Field */}
                  <div className="relative">
                    <label className={`block text-[10px] font-mono uppercase tracking-wider mb-1 font-bold ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>
                      Check-In Date *
                    </label>
                    <div className="relative">
                      <input
                        type="text"
                        readOnly
                        required
                        placeholder="Select check-in date"
                        value={formatDisplayDate(futureCheckIn)}
                        onClick={handleCheckInClick}
                        className={`block w-full px-3 py-2.5 rounded-xl text-xs focus:outline-none transition-colors border cursor-pointer ${theme.input}`}
                      />
                      {showRoomWarning === 'checkin' && (
                        <div className="absolute bottom-full left-0 mb-2 z-50 whitespace-nowrap bg-rose-950 text-rose-200 text-[10px] font-bold px-3 py-1.5 rounded-xl shadow-2xl border border-rose-900 animate-bounce">
                          ⚠️ Please select a room first.
                        </div>
                      )}

                      {activePopover === 'checkin' && futureRoomId && (
                        <div className={`absolute top-full left-0 mt-2 z-50 w-[300px] shadow-2xl rounded-2xl p-1 border ${isDarkMode ? 'bg-zinc-950 border-zinc-800 text-white' : 'bg-white border-slate-200 text-slate-800'}`}>
                          <div className="flex justify-end p-1">
                            <button
                              type="button"
                              onClick={() => setActivePopover(null)}
                              className={`text-[10px] font-mono px-2 py-0.5 rounded transition-colors ${isDarkMode ? 'text-zinc-400 hover:text-white hover:bg-zinc-800' : 'text-slate-500 hover:text-slate-800 hover:bg-slate-100'}`}
                            >
                              ✕ Close
                            </button>
                          </div>
                          <FutureStayCalendar
                            selectedRoom={futureRoomId}
                            bookings={bookings}
                            futureCheckIn={futureCheckIn}
                            futureCheckOut={futureCheckOut}
                            isDarkMode={isDarkMode}
                            onClearSelection={() => {
                              setFutureCheckIn('');
                              setFutureCheckOut('');
                              setFutureStayError('');
                            }}
                            onSelectDate={(dateStr) => {
                              setFutureCheckIn(dateStr);
                              if (futureCheckOut && dateStr >= futureCheckOut) {
                                setFutureCheckOut('');
                              }
                              setFutureStayError('');
                              setActivePopover(null);
                            }}
                          />
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Check-Out Date Field */}
                  <div className="relative">
                    <label className={`block text-[10px] font-mono uppercase tracking-wider mb-1 font-bold ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>
                      Check-Out Date *
                    </label>
                    <div className="relative">
                      <input
                        type="text"
                        readOnly
                        required
                        placeholder="Select check-out date"
                        value={formatDisplayDate(futureCheckOut)}
                        onClick={handleCheckOutClick}
                        className={`block w-full px-3 py-2.5 rounded-xl text-xs focus:outline-none transition-colors border cursor-pointer ${theme.input}`}
                      />
                      {showRoomWarning === 'checkout' && (
                        <div className="absolute bottom-full right-0 mb-2 z-50 whitespace-nowrap bg-rose-950 text-rose-200 text-[10px] font-bold px-3 py-1.5 rounded-xl shadow-2xl border border-rose-900 animate-bounce">
                          ⚠️ Please select a room first.
                        </div>
                      )}

                      {activePopover === 'checkout' && futureRoomId && (
                        <div className={`absolute top-full right-0 mt-2 z-50 w-[300px] shadow-2xl rounded-2xl p-1 border ${isDarkMode ? 'bg-zinc-950 border-zinc-800 text-white' : 'bg-white border-slate-200 text-slate-800'}`}>
                          <div className="flex justify-end p-1">
                            <button
                              type="button"
                              onClick={() => setActivePopover(null)}
                              className={`text-[10px] font-mono px-2 py-0.5 rounded transition-colors ${isDarkMode ? 'text-zinc-400 hover:text-white hover:bg-zinc-800' : 'text-slate-500 hover:text-slate-800 hover:bg-slate-100'}`}
                            >
                              ✕ Close
                            </button>
                          </div>
                          <FutureStayCalendar
                            selectedRoom={futureRoomId}
                            bookings={bookings}
                            futureCheckIn={futureCheckIn}
                            futureCheckOut={futureCheckOut}
                            isDarkMode={isDarkMode}
                            onClearSelection={() => {
                              setFutureCheckIn('');
                              setFutureCheckOut('');
                              setFutureStayError('');
                            }}
                            onSelectDate={(dateStr) => {
                              if (futureCheckIn && dateStr <= futureCheckIn) {
                                setFutureStayError('❌ Check-out date must occur after check-in date.');
                                return;
                              }
                              const blockedDates = getBlockedDatesForRoom(futureRoomId);
                              let hasOverlap = false;
                              if (futureCheckIn) {
                                const startD = new Date(futureCheckIn);
                                const endD = new Date(dateStr);
                                const temp = new Date(startD);
                                while (temp < endD) {
                                  const y = temp.getFullYear();
                                  const m = String(temp.getMonth() + 1).padStart(2, '0');
                                  const d = String(temp.getDate()).padStart(2, '0');
                                  const checkDate = `${y}-${m}-${d}`;
                                  if (blockedDates[checkDate]) {
                                    hasOverlap = true;
                                    break;
                                  }
                                  temp.setDate(temp.getDate() + 1);
                                }
                              }
                              if (hasOverlap) {
                                setFutureStayError('❌ Selected range overlaps with an existing booking.');
                                return;
                              }
                              setFutureCheckOut(dateStr);
                              setFutureStayError('');
                              setActivePopover(null);
                            }}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Occasion Booking Toggle and Guest Count selection for Future stays */}
                {(() => {
                  const r = rooms.find(rm => rm.id === futureRoomId);
                  if (!r) return null;
                  if (r.roomType === '2 Bedroom Apartment' || r.roomType === '3 Bedroom Apartment') {
                    return (
                      <div className={`p-4 rounded-2xl border ${isDarkMode ? 'bg-zinc-950 border-zinc-800' : 'bg-slate-50 border-slate-200'} space-y-4`}>
                        <div className="flex items-center justify-between">
                          <div className="pr-4">
                            <span className={`text-xs font-bold block ${isDarkMode ? 'text-zinc-100' : 'text-slate-800'}`}>Occasion Booking Mode</span>
                            <span className={`text-[10px] block leading-normal ${isDarkMode ? 'text-zinc-500' : 'text-slate-550'} mt-0.5`}>
                              Weddings, parties, or social gatherings (Premium rates apply).
                            </span>
                          </div>
                          <input
                            type="checkbox"
                            checked={futureIsOccasion}
                            onChange={(e) => {
                              setFutureIsOccasion(e.target.checked);
                              setFutureGuestCount('1');
                            }}
                            className="w-4.5 h-4.5 rounded-lg text-blue-600 border-zinc-300 dark:border-zinc-700 focus:ring-blue-500 cursor-pointer shrink-0"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className={`block text-[10px] font-mono uppercase tracking-wider font-bold ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>
                            Number of Guests (Max {futureIsOccasion ? (r.occasionBookingMaxGuests || 8) : (r.normalBookingMaxGuests || 4)})
                          </label>
                          <select
                            value={futureGuestCount}
                            onChange={(e) => setFutureGuestCount(e.target.value)}
                            className={`block w-full px-3 py-2.5 rounded-xl text-xs focus:outline-none font-mono transition-colors ${theme.input}`}
                          >
                            {Array.from(
                              { length: futureIsOccasion ? (r.occasionBookingMaxGuests || 8) : (r.normalBookingMaxGuests || 4) },
                              (_, i) => (i + 1).toString()
                            ).map(num => (
                              <option key={num} value={num}>{num} {num === '1' ? 'Guest' : 'Guests'}</option>
                            ))}
                          </select>
                        </div>
                      </div>
                    );
                  } else {
                    return (
                      <div className="space-y-1.5">
                        <label className={`block text-[10px] font-mono uppercase tracking-wider font-bold ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>
                          Number of Guests (Max {r.maxGuests || 2})
                        </label>
                        <select
                          value={futureGuestCount}
                          onChange={(e) => setFutureGuestCount(e.target.value)}
                          className={`block w-full px-3 py-2.5 rounded-xl text-xs focus:outline-none font-mono transition-colors ${theme.input}`}
                        >
                          {Array.from({ length: r.maxGuests || 2 }, (_, i) => (i + 1).toString()).map(num => (
                            <option key={num} value={num}>{num} {num === '1' ? 'Guest' : 'Guests'}</option>
                          ))}
                        </select>
                      </div>
                    );
                  }
                })()}

                {/* Live pricing estimation card */}
                {(() => {
                  const r = rooms.find(rm => rm.id === futureRoomId);
                  const n = getModalNights();
                  if (!r || n <= 0) return null;
                  
                  let baseRate = r.price;
                  if (r.roomType === '2 Bedroom Apartment' || r.roomType === '3 Bedroom Apartment') {
                    baseRate = futureIsOccasion 
                      ? (r.occasionBookingPrice || 1000) 
                      : (r.normalBookingPrice || 600);
                  }
                  const tot = baseRate * n;
                  const dep = tot * 0.5;

                  return (
                    <div className={`p-4 rounded-2xl border text-xs font-mono space-y-1 ${
                      isDarkMode ? 'bg-zinc-950 border-zinc-800 text-zinc-300' : 'bg-slate-50 border-slate-200 text-slate-700'
                    }`}>
                      <div className="flex justify-between">
                        <span>Nights:</span>
                        <span className="font-bold">{n} nights</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Total Stay Cost:</span>
                        <span className="font-bold text-blue-500">GH₵{tot.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between text-amber-500">
                        <span>Min Deposit (50%):</span>
                        <span className="font-bold">GH₵{dep.toFixed(2)}</span>
                      </div>
                    </div>
                  );
                })()}

                <div>
                  <label className={`block text-[10px] font-mono uppercase tracking-wider mb-1 font-bold ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>
                    Amount Received / Deposit (GH₵) *
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    step="0.01"
                    placeholder="Enter deposit amount"
                    value={futureAmountPaid || ''}
                    onChange={(e) => setFutureAmountPaid(parseFloat(e.target.value) || 0)}
                    className={`block w-full px-3 py-2.5 rounded-xl text-xs focus:outline-none transition-colors border ${theme.input}`}
                  />
                </div>

                {futureStayError && (
                  <div className="p-3 bg-red-950/40 border border-red-900 text-xs text-red-400 rounded-xl font-mono">
                    ⚠ {futureStayError}
                  </div>
                )}

                <div className="flex gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowFutureStayModal(false)}
                    className={`flex-1 py-2.5 rounded-xl font-bold text-xs transition-all cursor-pointer ${
                      isDarkMode 
                        ? 'bg-zinc-950 hover:bg-zinc-850 border border-zinc-800 text-zinc-400' 
                        : 'bg-white hover:bg-slate-50 border border-slate-200 text-slate-600 shadow-xs'
                    }`}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isProcessingAction}
                    className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-bold rounded-xl text-xs transition-all cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    {isProcessingAction ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        Saving Lock...
                      </>
                    ) : (
                      'Lock Stay'
                    )}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* --- ARRIVAL WALK-IN BALANCE MODAL --- */}
      <AnimatePresence>
        {showArrivalModal && arrivalBooking && (() => {
          const selectedBooking = arrivalBooking;
          const depositPaid = Number((selectedBooking as any).amountPaid ?? (selectedBooking as any).deposit ?? (selectedBooking as any).amountReceived ?? 0);
          const totalPrice = Number(selectedBooking.totalPrice ?? 0);
          const balanceDue = totalPrice - depositPaid;

          return (
            <div className="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-50 backdrop-blur-sm">
              <motion.div
                initial={{ scale: 0.95, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.95, opacity: 0 }}
                className={`border rounded-3xl p-6 w-full max-w-md shadow-2xl relative max-h-[90vh] overflow-y-auto ${
                  isDarkMode ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-slate-200'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setShowArrivalModal(false)}
                  className={`absolute top-5 right-5 p-1.5 rounded-lg transition-all cursor-pointer ${
                    isDarkMode ? 'hover:bg-zinc-800 text-zinc-500 hover:text-white' : 'hover:bg-slate-100 text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <X className="w-4 h-4" />
                </button>

                <div className="flex items-center gap-2 mb-2">
                  <UserCheck className="w-5 h-5 text-emerald-500" />
                  <h3 className={`text-base font-extrabold tracking-tight ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                    Process Arrival Check-In
                  </h3>
                </div>
                <p className={`text-xs mb-4 ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>
                  Collect remaining balance to convert the future reservation into active check-in.
                </p>

                <div className={`p-4 rounded-2xl border text-xs font-mono space-y-2 mb-4 ${
                  isDarkMode ? 'bg-zinc-950 border-zinc-850 text-zinc-300' : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}>
                  <div>
                    <span className="text-zinc-500 text-[10px] uppercase block">Guest Name</span>
                    <strong className="text-sm text-zinc-900 dark:text-white">{selectedBooking.guestName}</strong>
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-zinc-800/10 dark:border-zinc-850">
                    <div>
                      <span className="text-zinc-500 text-[10px] uppercase block">Room</span>
                      <span className="font-bold">Room {selectedBooking.roomNumber}</span>
                    </div>
                    <div>
                      <span className="text-zinc-500 text-[10px] uppercase block">Total Price</span>
                      <span className="font-bold">GH₵{totalPrice.toFixed(2)}</span>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-zinc-800/10 dark:border-zinc-850">
                    <div>
                      <span className="text-zinc-500 text-[10px] uppercase block">Deposit Paid</span>
                      <span className="font-bold text-amber-500">GH₵{depositPaid.toFixed(2)}</span>
                    </div>
                    <div>
                      <span className="text-zinc-500 text-[10px] uppercase block">Balance Due</span>
                      <span className="font-bold text-blue-500">GH₵{balanceDue.toFixed(2)}</span>
                    </div>
                  </div>
                </div>

                <div className="space-y-4">
                  <div>
                    <label className={`block text-[10px] font-mono uppercase tracking-wider mb-2 font-bold ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>
                      Check-In Billing Pathway
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setArrivalPaymentPathway('payNow');
                          setArrivalAmountReceived(balanceDue);
                        }}
                        className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                          arrivalPaymentPathway === 'payNow'
                            ? 'border-emerald-500 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                            : 'border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-900/40 text-zinc-600 dark:text-zinc-400'
                        }`}
                      >
                        <div className="text-xs font-extrabold">Pay Balance Now</div>
                        <div className="text-[10px] opacity-80 mt-0.5">Collect GH₵{balanceDue.toFixed(2)} right now</div>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setArrivalPaymentPathway('payLater');
                          setArrivalAmountReceived(0);
                        }}
                        className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                          arrivalPaymentPathway === 'payLater'
                            ? 'border-blue-500 bg-blue-500/10 text-blue-600 dark:text-blue-400'
                            : 'border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-900/40 text-zinc-600 dark:text-zinc-400'
                        }`}
                      >
                        <div className="text-xs font-extrabold">Pay on Check-Out</div>
                        <div className="text-[10px] opacity-80 mt-0.5 font-sans">Collect GH₵{balanceDue.toFixed(2)} at checkout</div>
                      </button>
                    </div>
                  </div>

                  {arrivalPaymentPathway === 'payNow' && (
                    <div>
                      <label className={`block text-[10px] font-mono uppercase tracking-wider mb-1 font-bold ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>
                        Amount Received (Balance Cleared)
                      </label>
                      <input
                        type="number"
                        disabled
                        value={balanceDue}
                        className={`block w-full px-3 py-2.5 rounded-xl text-xs focus:outline-none transition-colors border opacity-70 bg-zinc-100 dark:bg-zinc-950 ${theme.input}`}
                      />
                    </div>
                  )}

                  <div className="flex gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => setShowArrivalModal(false)}
                      className={`flex-1 py-2.5 rounded-xl font-bold text-xs transition-all cursor-pointer ${
                        isDarkMode 
                          ? 'bg-zinc-950 hover:bg-zinc-850 border border-zinc-800 text-zinc-400' 
                          : 'bg-white hover:bg-slate-50 border border-slate-200 text-slate-600 shadow-xs'
                      }`}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={isProcessingAction}
                      onClick={handleConfirmArrivalCheckIn}
                      className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold rounded-xl text-xs transition-all cursor-pointer flex items-center justify-center gap-1.5 shadow-md shadow-emerald-500/10"
                    >
                      {isProcessingAction ? (
                        <>
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          Completing...
                        </>
                      ) : (
                        'Confirm Check-In'
                      )}
                    </button>
                  </div>
                </div>
              </motion.div>
            </div>
          );
        })()}
      </AnimatePresence>

      {/* --- AUTOMATED PRINT INVOICE MODAL --- */}
      <AnimatePresence>
        {showPrintInvoiceModal && invoiceBooking && (() => {
          const start = new Date(invoiceBooking.checkInDate);
          const end = new Date(invoiceBooking.checkOutDate);
          const diffTime = Math.max(0, end.getTime() - start.getTime());
          const numberOfNights = Math.max(1, Math.ceil(diffTime / (1000 * 60 * 60 * 24)));

          const matchingRoom = rooms.find(r => r.id === invoiceBooking.roomId);
          const roomType = matchingRoom?.roomType || 'Standard Room';
          const nightlyRate = matchingRoom?.price || (invoiceBooking.totalPrice / numberOfNights);

          const total = invoiceBooking.totalPrice;

          let paymentsMade = Number(invoiceBooking.amountPaid ?? invoiceBooking.deposit ?? invoiceBooking.amountReceived ?? 0);
          if (paymentsMade === 0) {
            if (invoiceType === 'CheckOut') {
              paymentsMade = total;
            } else {
              if (invoiceBooking.paymentStatus === 'Paid') {
                paymentsMade = total;
              } else if (invoiceBooking.paymentStatus === 'Partial' || invoiceBooking.paymentStatus.includes('Partial')) {
                paymentsMade = total / 2;
              } else {
                paymentsMade = 0;
              }
            }
          }
          const balanceDue = Math.max(0, total - paymentsMade);
          const invoiceNum = `INV-${invoiceBooking.id.replace('book_', '').toUpperCase()}`;
          const dateOfIssue = new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
          const currentTime = new Date().toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' });

          return (
            <div className="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-50 backdrop-blur-sm">
              <style>{`
                @media print {
                  @page {
                    size: 80mm auto;
                    margin: 0;
                  }
                  body {
                    background: white !important;
                    color: black !important;
                  }
                  body * {
                    display: none !important;
                  }
                  .printable-invoice-modal, .printable-invoice-modal * {
                    display: block !important;
                  }
                  .printable-invoice-modal {
                    position: absolute !important;
                    left: 0 !important;
                    top: 0 !important;
                    width: 76mm !important;
                    padding: 8px !important;
                    background: white !important;
                    color: black !important;
                    box-shadow: none !important;
                    font-size: 11px !important;
                  }
                  .printable-invoice-modal h1 {
                    font-size: 16px !important;
                    margin-bottom: 2px !important;
                  }
                  .printable-invoice-modal h3 {
                    font-size: 10px !important;
                    margin-bottom: 2px !important;
                    border-bottom: 1px dashed #ccc !important;
                    padding-bottom: 2px !important;
                  }
                  .printable-invoice-modal table {
                    display: table !important;
                    width: 100% !important;
                    font-size: 10px !important;
                    border-collapse: collapse !important;
                  }
                  .printable-invoice-modal thead {
                    display: table-header-group !important;
                  }
                  .printable-invoice-modal tbody {
                    display: table-row-group !important;
                  }
                  .printable-invoice-modal tr {
                    display: table-row !important;
                    border-bottom: 1px solid #eee !important;
                  }
                  .printable-invoice-modal th, .printable-invoice-modal td {
                    display: table-cell !important;
                    padding: 4px !important;
                  }
                  .printable-invoice-modal .flex, 
                  .printable-invoice-modal .grid {
                    display: flex !important;
                    flex-direction: column !important;
                    gap: 4px !important;
                  }
                  .printable-invoice-modal .flex-row, 
                  .printable-invoice-modal .grid-cols-2 {
                    display: flex !important;
                    flex-direction: column !important;
                    gap: 2px !important;
                  }
                  .no-print, button, .no-print *, [data-html2canvas-ignore] {
                    display: none !important;
                  }
                  .printable-footer {
                    display: block !important;
                    border-top: 1px dashed #000 !important;
                    margin-top: 8px !important;
                    padding-top: 4px !important;
                    font-size: 9px !important;
                    font-weight: bold !important;
                    color: black !important;
                    text-align: center !important;
                  }
                }
              `}</style>
              <motion.div
                initial={{ scale: 0.95, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.95, opacity: 0 }}
                className={`border w-full max-w-2xl shadow-xl rounded-xl p-6 relative max-h-[95vh] overflow-y-auto ${
                  isDarkMode ? 'bg-zinc-900 border-zinc-800 text-zinc-100' : 'bg-white border-zinc-200 text-zinc-900'
                }`}
              >
                {/* Close modal button */}
                <button
                  onClick={() => setShowPrintInvoiceModal(false)}
                  className={`absolute top-5 right-5 p-1.5 rounded-lg transition-all cursor-pointer no-print ${
                    isDarkMode ? 'hover:bg-zinc-800 text-zinc-500 hover:text-white' : 'hover:bg-slate-100 text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <X className="w-4 h-4" />
                </button>

                <div id="print-invoice-sheet" className="printable-invoice-modal space-y-6 print:w-[76mm] print:p-2 print:text-xs print:shadow-none print:space-y-3">
                  {/* High-visibility header layout */}
                  <div className="flex flex-col sm:flex-row justify-between items-start gap-4 pb-6 border-b border-zinc-200 dark:border-zinc-800 print:flex-col print:gap-1 print:pb-2 print:border-b-dashed print:border-zinc-300">
                    <div>
                      <h1 className="text-3xl font-extrabold tracking-tight text-blue-600 dark:text-blue-400 print:text-lg">Nabslodge</h1>
                      <p className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-widest mt-1 print:text-[10px] print:tracking-normal print:mt-0">
                        Nabslodge {branch}
                      </p>
                      <p className="text-[10px] text-zinc-400 dark:text-zinc-500 font-mono mt-0.5 print:text-[8px] print:mt-0">
                        Official {invoiceType === 'CheckIn' ? 'Check-In Booking' : 'Check-Out Settlement'} Invoice
                      </p>
                    </div>
                    <div className="text-left sm:text-right font-mono text-xs space-y-1 print:text-[10px] print:space-y-0.5 print:text-left">
                      <div><span className="text-zinc-500">Invoice No:</span> <strong className="font-bold">{invoiceNum}</strong></div>
                      <div><span className="text-zinc-500">Date of Issue:</span> <span>{dateOfIssue}</span></div>
                      <div><span className="text-zinc-500">Current Time:</span> <span>{currentTime}</span></div>
                      <div className="print:hidden">
                        <span className="text-zinc-500">Status:</span> 
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                          invoiceType === 'CheckOut' ? 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20' : 'bg-blue-500/10 text-blue-500 border border-blue-500/20'
                        }`}>{invoiceType === 'CheckOut' ? 'SETTLED' : 'ISSUED'}</span>
                      </div>
                    </div>
                  </div>

                  {/* Guest and Lodging details */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 py-2 print:flex print:flex-col print:gap-2 print:py-1">
                    <div>
                      <h3 className="text-xs font-bold font-mono uppercase tracking-wider text-zinc-400 dark:text-zinc-500 mb-2 print:text-[10px] print:mb-0.5">Guest Information</h3>
                      <div className="space-y-1 text-sm print:text-xs print:space-y-0.5">
                        <div className="font-bold print:text-[11px]">{invoiceBooking.guestName}</div>
                        <div className="text-zinc-500 dark:text-zinc-400 font-mono text-xs print:text-[10px]">Contact: {invoiceBooking.guestContact}</div>
                        <div className="text-zinc-400 dark:text-zinc-500 text-xs print:text-[10px]">Processed by: {invoiceBooking.receptionistName} (Staff ID: {invoiceBooking.receptionistId})</div>
                      </div>
                    </div>
                    <div>
                      <h3 className="text-xs font-bold font-mono uppercase tracking-wider text-zinc-400 dark:text-zinc-500 mb-2 print:text-[10px] print:mb-0.5">Stay Schedule</h3>
                      <div className="grid grid-cols-2 gap-2 text-xs font-mono print:flex print:flex-col print:gap-0.5">
                        <div>
                          <span className="text-zinc-500 block text-[9px] uppercase print:inline print:mr-1">Check-In:</span>
                          <span className="font-bold print:text-[10px]">{invoiceBooking.checkInDate}</span>
                        </div>
                        <div>
                          <span className="text-zinc-500 block text-[9px] uppercase print:inline print:mr-1">Check-Out:</span>
                          <span className="font-bold print:text-[10px]">{invoiceBooking.checkOutDate}</span>
                        </div>
                        <div className="col-span-2 pt-1 print:pt-0">
                          <span className="text-zinc-500 block text-[9px] uppercase print:inline print:mr-1">Total Stay Duration:</span>
                          <span className="font-bold print:text-[10px]">{numberOfNights} {numberOfNights === 1 ? 'Night' : 'Nights'}</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Clean itemized grid table */}
                  <div>
                    <h3 className="text-xs font-bold font-mono uppercase tracking-wider text-zinc-400 dark:text-zinc-500 mb-2.5 print:text-[10px] print:mb-0.5">Billing Itemization</h3>
                    <div className="border border-zinc-200 dark:border-zinc-800 rounded-lg overflow-hidden print:border-zinc-300">
                      <table className="w-full text-left text-xs font-mono print:text-[10px]">
                        <thead>
                          <tr className="bg-zinc-50 dark:bg-zinc-850/50 border-b border-zinc-200 dark:border-zinc-800 print:bg-zinc-100 print:border-zinc-300">
                            <th className="p-3 font-bold text-zinc-500 print:p-1.5 print:text-[10px]">Accommodation Item</th>
                            <th className="p-3 font-bold text-zinc-500 text-center print:p-1.5 print:text-[10px]">Nights</th>
                            <th className="p-3 font-bold text-zinc-500 text-right print:p-1.5 print:text-[10px]">Rate</th>
                            <th className="p-3 font-bold text-zinc-500 text-right print:p-1.5 print:text-[10px]">Total Price</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800 print:divide-zinc-300">
                          <tr>
                            <td className="p-3 print:p-1.5">
                              <span className="font-bold block print:text-[10px]">Room {invoiceBooking.roomNumber}</span>
                              <span className="text-[10px] text-zinc-400 dark:text-zinc-500 print:text-[8px]">{roomType}</span>
                            </td>
                            <td className="p-3 text-center print:p-1.5">{numberOfNights}</td>
                            <td className="p-3 text-right print:p-1.5">GH₵{((total - Number((invoiceBooking as any).lateCheckOutFeeApplied || 0)) / numberOfNights).toFixed(2)}</td>
                            <td className="p-3 text-right font-bold print:p-1.5">GH₵{(total - Number((invoiceBooking as any).lateCheckOutFeeApplied || 0)).toFixed(2)}</td>
                          </tr>
                          {Number((invoiceBooking as any).lateCheckOutFeeApplied) > 0 && (
                            <tr>
                              <td className="p-3 print:p-1.5">
                                <span className="font-bold block print:text-[10px]">Late Check-Out Fee</span>
                                <span className="text-[10px] text-zinc-400 dark:text-zinc-500 print:text-[8px]">Late checkout extension fee applied</span>
                              </td>
                              <td className="p-3 text-center print:p-1.5">-</td>
                              <td className="p-3 text-right print:p-1.5">GH₵{Number((invoiceBooking as any).lateCheckOutFeeApplied).toFixed(2)}</td>
                              <td className="p-3 text-right font-bold print:p-1.5">GH₵{Number((invoiceBooking as any).lateCheckOutFeeApplied).toFixed(2)}</td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Financial Breakdown Summary */}
                  <div className="flex justify-end pt-2 print:pt-1 print:w-full">
                    <div className="w-full sm:w-80 space-y-2.5 font-mono text-xs print:w-full print:space-y-1 print:text-[10px]">
                      <div className="w-full text-[10px] font-bold text-slate-500 uppercase tracking-wider bg-slate-100 border border-slate-200 py-2.5 rounded-lg text-center dark:bg-zinc-900/40 dark:border-zinc-800">
                        All charges are flat and tax-exempt
                      </div>
                      <div className="border-t border-zinc-200 dark:border-zinc-800 pt-2 flex justify-between font-bold text-sm print:pt-1 print:border-t-dashed print:border-zinc-300">
                        <span>Total Stay Charge:</span>
                        <span>GH₵{total.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between text-emerald-600 dark:text-emerald-400 font-semibold print:text-black">
                        <span>Payments Made:</span>
                        <span>- GH₵{paymentsMade.toFixed(2)}</span>
                      </div>
                      <div className="border-t border-double border-zinc-300 dark:border-zinc-700 pt-2.5 flex justify-between font-black text-base text-blue-600 dark:text-blue-400 print:pt-1 print:border-t-dashed print:border-zinc-300 print:text-black print:text-xs">
                        <span>Total Balance Due:</span>
                        <span>GH₵{balanceDue.toFixed(2)}</span>
                      </div>
                    </div>
                  </div>

                  {/* Thank you and disclaimer footer */}
                  <div className="text-center pt-8 border-t border-zinc-100 dark:border-zinc-800 space-y-1 print:pt-4 print:border-t-dashed print:border-zinc-300">
                    <p className="text-[10px] text-zinc-400 dark:text-zinc-500 print:text-[8px]">
                      Thank you for choosing Nabslodge! For inquiries or reservation extensions, contact customer care.
                    </p>
                    <p className="text-[9px] text-zinc-500 dark:text-zinc-600 print:text-[8px]">
                      Nabslodge © 2026. All rights reserved.
                    </p>
                  </div>

                  <div className="mt-8 pt-4 border-t border-dashed border-zinc-200 text-center text-[10px] text-zinc-400 font-medium tracking-wide printable-footer print:mt-4 print:pt-2 print:text-[9px] print:text-black">
                    Web app developed by SUALAH TELLEM (0553189032)
                  </div>
                </div>

                {/* Print Control buttons */}
                <div className="flex flex-col sm:flex-row gap-3 pt-6 border-t border-zinc-200 dark:border-zinc-800 mt-6 no-print">
                  <button
                    onClick={() => openPrintPreview({
                      elementId: 'print-invoice-sheet',
                      title: `Invoice Ref: INV-${invoiceBooking.id.replace('book_', '').toUpperCase()}`,
                      documentType: 'Invoice',
                      invoiceNum: `INV-${invoiceBooking.id.replace('book_', '').toUpperCase()}`,
                      guestName: invoiceBooking.guestName,
                      roomNumber: invoiceBooking.roomNumber,
                      checkInDate: invoiceBooking.checkInDate,
                      checkOutDate: invoiceBooking.checkOutDate,
                      numberOfNights: numberOfNights,
                      totalPrice: invoiceBooking.totalPrice,
                      paymentStatus: invoiceBooking.paymentStatus || 'Paid',
                      bookingObj: invoiceBooking
                    })}
                    className="bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 font-semibold px-4 py-3 rounded-lg hover:opacity-90 transition-all flex items-center justify-center gap-2 cursor-pointer shadow-md flex-1 text-sm animate-pulse"
                  >
                    <Printer className="w-4 h-4" /> Print (Browser)
                  </button>
                  <button
                    onClick={handleDownloadInvoicePDF}
                    className="bg-blue-600 hover:bg-blue-500 text-white font-semibold px-4 py-3 rounded-lg transition-all flex items-center justify-center gap-2 cursor-pointer shadow-md flex-1 text-sm"
                  >
                    <Receipt className="w-4 h-4" /> Save as PDF
                  </button>
                  <button
                    onClick={() => setShowPrintInvoiceModal(false)}
                    className={`flex-1 py-3 font-semibold rounded-lg text-xs transition-all cursor-pointer border text-center ${
                      isDarkMode 
                        ? 'bg-zinc-850 hover:bg-zinc-800 text-zinc-300 border-zinc-700' 
                        : 'bg-zinc-50 hover:bg-zinc-100 text-zinc-700 border-zinc-200'
                    }`}
                  >
                    Close & Return to Dashboard
                  </button>
                </div>
              </motion.div>
            </div>
          );
        })()}
      </AnimatePresence>

      {/* --- PRINT PREVIEW & DATE RANGE CONFIRMATION MODAL --- */}
      <AnimatePresence>
        {showPrintPreviewModal && printPreviewConfig && (
          <div className="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-50 backdrop-blur-md">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className={`border w-full max-w-2xl shadow-2xl rounded-2xl p-6 relative max-h-[92vh] flex flex-col ${
                isDarkMode ? 'bg-zinc-900 border-zinc-800 text-zinc-100' : 'bg-white border-zinc-200 text-zinc-900'
              }`}
            >
              {/* Header */}
              <div className="flex justify-between items-start pb-4 border-b border-zinc-200 dark:border-zinc-800">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 rounded-xl bg-blue-500/10 text-blue-500 dark:bg-blue-500/20">
                    <Printer className="w-6 h-6" />
                  </div>
                  <div>
                    <h2 className="text-lg font-bold tracking-tight">Print Preview & Date Range Verification</h2>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      Verify the invoice stay period and billing totals before launching the printer dialog.
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setShowPrintPreviewModal(false)}
                  className={`p-2 rounded-lg transition-all ${
                    isDarkMode ? 'hover:bg-zinc-800 text-zinc-400' : 'hover:bg-slate-100 text-slate-500'
                  }`}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Scrollable Content */}
              <div className="overflow-y-auto py-4 space-y-4 flex-1">
                {/* Date Range & Invoice Period Banner */}
                <div className="p-4 rounded-xl bg-gradient-to-r from-blue-500/10 via-indigo-500/10 to-purple-500/10 border border-blue-500/20 dark:border-blue-500/30">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400 flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5" /> Verified Invoice Stay Period
                    </span>
                    <span className="text-xs font-mono font-bold px-2.5 py-0.5 rounded-full bg-blue-500/20 text-blue-600 dark:text-blue-300">
                      {printPreviewConfig.numberOfNights || 1} {(printPreviewConfig.numberOfNights || 1) === 1 ? 'Night' : 'Nights'} Duration
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div className="p-2.5 bg-white/70 dark:bg-zinc-800/70 rounded-lg border border-zinc-200/50 dark:border-zinc-700/50">
                      <span className="text-[10px] text-zinc-500 dark:text-zinc-400 uppercase font-mono block">Check-In Date</span>
                      <span className="text-sm font-bold font-mono">{printPreviewConfig.checkInDate || 'N/A'}</span>
                    </div>
                    <div className="p-2.5 bg-white/70 dark:bg-zinc-800/70 rounded-lg border border-zinc-200/50 dark:border-zinc-700/50">
                      <span className="text-[10px] text-zinc-500 dark:text-zinc-400 uppercase font-mono block">Check-Out Date</span>
                      <span className="text-sm font-bold font-mono">{printPreviewConfig.checkOutDate || 'N/A'}</span>
                    </div>
                  </div>

                  <div className="mt-3 pt-3 border-t border-blue-500/20 flex flex-wrap justify-between items-center text-xs gap-2">
                    <div>
                      <span className="text-zinc-500">Guest:</span> <strong className="font-semibold">{printPreviewConfig.guestName || 'Valued Guest'}</strong>
                      <span className="mx-2 text-zinc-400">|</span>
                      <span className="text-zinc-500">Room:</span> <strong className="font-semibold">{printPreviewConfig.roomNumber || 'N/A'}</strong>
                    </div>
                    <div className="font-mono">
                      <span className="text-zinc-500">Total Billed:</span> <strong className="text-emerald-600 dark:text-emerald-400 font-extrabold text-sm">GH₵ {printPreviewConfig.totalPrice?.toFixed(2) || '0.00'}</strong>
                    </div>
                  </div>
                </div>

                {/* Date Range Confirmation Checkbox */}
                <label className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition-all ${
                  isRangeConfirmed 
                    ? (isDarkMode ? 'bg-emerald-950/20 border-emerald-500/30 text-emerald-300' : 'bg-emerald-50 border-emerald-300 text-emerald-900')
                    : (isDarkMode ? 'bg-zinc-800/50 border-zinc-700' : 'bg-slate-50 border-slate-200')
                }`}>
                  <input
                    type="checkbox"
                    checked={isRangeConfirmed}
                    onChange={(e) => setIsRangeConfirmed(e.target.checked)}
                    className="mt-0.5 rounded text-blue-600 focus:ring-blue-500 w-4 h-4 cursor-pointer"
                  />
                  <div className="text-xs">
                    <span className="font-bold block text-sm mb-0.5">Confirm Selected Invoice Date Range & Stay Period</span>
                    <span className="text-[11px] opacity-80 leading-relaxed block">
                      I have reviewed and confirmed that the stay schedule ({printPreviewConfig.checkInDate} to {printPreviewConfig.checkOutDate}) and itemized billing charges are accurate.
                    </span>
                  </div>
                </label>

                {/* Visual Document Miniature Frame */}
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-zinc-400 font-mono mb-2 block">
                    Document Layout Preview
                  </span>
                  <div className="p-4 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white text-zinc-900 shadow-inner max-h-56 overflow-y-auto font-sans text-xs space-y-3">
                    <div className="flex justify-between items-center pb-2 border-b border-zinc-200">
                      <div>
                        <h4 className="font-black text-base text-blue-600 tracking-tight">NABSLODGE</h4>
                        <p className="text-[10px] text-zinc-500 uppercase">{branch} Branch</p>
                      </div>
                      <div className="text-right font-mono text-[10px] text-zinc-600">
                        <div>Ref: {printPreviewConfig.invoiceNum || printPreviewConfig.title}</div>
                        <div>Issued: {new Date().toLocaleDateString()}</div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-[11px] py-1 bg-zinc-50 p-2.5 rounded-lg border border-zinc-200">
                      <div>
                        <span className="text-zinc-500 text-[10px] block">GUEST NAME</span>
                        <strong className="text-zinc-800">{printPreviewConfig.guestName || 'Valued Guest'}</strong>
                      </div>
                      <div>
                        <span className="text-zinc-500 text-[10px] block">ACCOMMODATION</span>
                        <strong className="text-zinc-800">Room {printPreviewConfig.roomNumber || 'N/A'}</strong>
                      </div>
                      <div className="col-span-2 pt-1 border-t border-zinc-200">
                        <span className="text-zinc-500 text-[10px] block">INVOICE PERIOD</span>
                        <strong className="text-blue-700">{printPreviewConfig.checkInDate} ➔ {printPreviewConfig.checkOutDate} ({printPreviewConfig.numberOfNights || 1} Nights)</strong>
                      </div>
                    </div>

                    <div className="flex justify-between items-center font-bold text-sm pt-1">
                      <span>Total Amount Billed:</span>
                      <span className="text-emerald-700">GH₵ {printPreviewConfig.totalPrice?.toFixed(2) || '0.00'}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 flex flex-col sm:flex-row gap-2.5">
                <button
                  onClick={() => setShowPrintPreviewModal(false)}
                  className={`px-4 py-2.5 rounded-xl font-bold text-xs transition-all cursor-pointer border flex-1 ${
                    isDarkMode ? 'bg-zinc-800 hover:bg-zinc-700 text-zinc-300 border-zinc-700' : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-300'
                  }`}
                >
                  Cancel / Edit Range
                </button>
                <button
                  onClick={() => {
                    if (typeof window !== 'undefined') {
                      // 1. Immediately close the modal state to restore the background screen
                      setShowPrintPreviewModal(false);
                      
                      // 2. Trigger programmatic PDF generation and download
                      if (printPreviewConfig.documentType === 'Invoice') {
                        handleDownloadInvoicePDF();
                      } else {
                        handleDownloadReceipt();
                      }
                      
                      // 3. Workspace focus restoration safely back to the main container
                      setTimeout(() => {
                        const container = document.getElementById('receptionist-dashboard-container');
                        if (container) {
                          container.focus();
                        }
                      }, 100);
                    }
                  }}
                  className="px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl text-xs transition-all cursor-pointer shadow-md flex-1 flex items-center justify-center gap-1.5"
                >
                  <Receipt className="w-4 h-4" /> Save Verified PDF
                </button>
                <button
                  disabled={!isRangeConfirmed}
                  onClick={() => {
                    if (typeof window !== 'undefined') {
                      // 1. Immediately close the modal state to restore the background screen
                      setShowPrintPreviewModal(false);
                      
                      // 2. Trigger the native system print dialogue
                      triggerPrint(printPreviewConfig.elementId, printPreviewConfig.title);
                      
                      // 3. Workspace focus restoration safely back to the main container
                      setTimeout(() => {
                        const container = document.getElementById('receptionist-dashboard-container');
                        if (container) {
                          container.focus();
                        }
                      }, 100);
                    }
                  }}
                  className={`px-5 py-2.5 font-bold rounded-xl text-xs transition-all cursor-pointer flex-1 flex items-center justify-center gap-1.5 shadow-lg ${
                    isRangeConfirmed
                      ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-500/20'
                      : 'bg-zinc-400 dark:bg-zinc-700 text-zinc-200 cursor-not-allowed opacity-50'
                  }`}
                >
                  <Printer className="w-4 h-4" /> Confirm & Print
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* --- FAB MENU --- */}
      <div className="fixed bottom-6 right-6 z-40 flex flex-col items-end gap-3">
        <AnimatePresence>
          {isFabOpen && (
            <motion.div
              initial={{ opacity: 0, y: 15, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 15, scale: 0.9 }}
              className="flex flex-col items-end gap-3"
            >
              <button
                onClick={() => { setIsFabOpen(false); setActiveTab('history'); }}
                className="flex items-center gap-3 group"
              >
                <span className={`px-3 py-1.5 rounded-lg text-xs font-bold shadow-md ${isDarkMode ? 'bg-zinc-800 text-zinc-200' : 'bg-white text-slate-700'}`}>Guest Lookup</span>
                <div className={`w-12 h-12 rounded-full flex items-center justify-center shadow-md transition-transform group-hover:scale-105 cursor-pointer ${isDarkMode ? 'bg-indigo-600 text-white' : 'bg-indigo-600 text-white'}`}>
                  <Search className="w-5 h-5" />
                </div>
              </button>

              <button
                onClick={() => { setIsFabOpen(false); setShowMaintenanceModal(true); }}
                className="flex items-center gap-3 group"
              >
                <span className={`px-3 py-1.5 rounded-lg text-xs font-bold shadow-md ${isDarkMode ? 'bg-zinc-800 text-zinc-200' : 'bg-white text-slate-700'}`}>Maintenance Report</span>
                <div className={`w-12 h-12 rounded-full flex items-center justify-center shadow-md transition-transform group-hover:scale-105 cursor-pointer ${isDarkMode ? 'bg-amber-600 text-white' : 'bg-amber-600 text-white'}`}>
                  <Wrench className="w-5 h-5" />
                </div>
              </button>

              <button
                onClick={() => { setIsFabOpen(false); setShowQuickCheckInModal(true); }}
                className="flex items-center gap-3 group"
              >
                <span className={`px-3 py-1.5 rounded-lg text-xs font-bold shadow-md ${isDarkMode ? 'bg-zinc-800 text-zinc-200' : 'bg-white text-slate-700'}`}>New Check-In</span>
                <div className={`w-12 h-12 rounded-full flex items-center justify-center shadow-md transition-transform group-hover:scale-105 cursor-pointer ${isDarkMode ? 'bg-blue-600 text-white' : 'bg-blue-600 text-white'}`}>
                  <UserPlus className="w-5 h-5" />
                </div>
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        <button
          onClick={() => setIsFabOpen(!isFabOpen)}
          className={`w-14 h-14 rounded-full flex items-center justify-center shadow-lg transition-transform z-50 cursor-pointer ${
            isFabOpen 
              ? 'bg-slate-700 hover:bg-slate-600 text-white rotate-45' 
              : 'bg-blue-600 hover:bg-blue-500 text-white hover:scale-105 shadow-blue-500/20'
          }`}
          aria-label="Open Actions Menu"
        >
          <Plus className="w-6 h-6 transition-transform" />
        </button>
      </div>

      <AnimatePresence>
        {showQuickCheckInModal && (
          <div className="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-50 backdrop-blur-sm">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className={`border rounded-3xl p-6 w-full max-w-md shadow-2xl relative max-h-[90vh] overflow-y-auto ${
                isDarkMode ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-slate-200'
              }`}
            >
              <button
                onClick={() => setShowQuickCheckInModal(false)}
                className={`absolute top-5 right-5 p-1.5 rounded-lg transition-all cursor-pointer ${
                  isDarkMode ? 'hover:bg-zinc-800 text-zinc-500 hover:text-white' : 'hover:bg-slate-100 text-slate-500 hover:text-slate-800'
                }`}
              >
                <X className="w-4 h-4" />
              </button>

              <h3 className={`text-lg font-bold mb-1 ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                Quick Check-In
              </h3>
              <p className={`text-xs mb-4 ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>
                Rapidly assign a guest to any available room.
              </p>

              <form onSubmit={(e) => { handleInlineReservationSubmit(e); if (!resError) setShowQuickCheckInModal(false); }} className="space-y-4 text-xs">
                <div>
                  <label className={`block text-xs font-mono uppercase tracking-wider mb-1.5 ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>
                    Available Room
                  </label>
                  <select
                    required
                    value={resRoomId}
                    onChange={(e) => setResRoomId(e.target.value)}
                    className={`block w-full px-3.5 py-2.5 rounded-xl text-xs focus:outline-none transition-colors ${theme.input}`}
                  >
                    <option value="" disabled>Select an available room</option>
                    {rooms.filter(r => r.status === 'Available').map(r => (
                      <option key={r.id} value={r.id}>Room {r.roomNumber} - {r.roomType} (GH₵{r.price}/night)</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={`block text-xs font-mono uppercase tracking-wider mb-1.5 ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>
                    Guest Name (Full Name)
                  </label>
                  <input
                    type="text"
                    required
                    value={resGuestName}
                    onChange={(e) => setResGuestName(e.target.value)}
                    className={`block w-full px-3.5 py-2.5 rounded-xl text-xs focus:outline-none transition-colors ${theme.input}`}
                  />
                </div>

                <div>
                  <label className={`block text-xs font-mono uppercase tracking-wider mb-1.5 ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>
                    Contact Phone Number
                  </label>
                  <input
                    type="text"
                    required
                    value={resGuestContact}
                    onChange={(e) => setResGuestContact(e.target.value)}
                    placeholder="e.g. 0245556789"
                    className={`block w-full px-3.5 py-2.5 rounded-xl text-xs focus:outline-none transition-colors ${theme.input}`}
                  />
                </div>

                <div className="relative">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-zinc-400 mb-1.5 font-bold">
                        Check-In Date & Time *
                      </label>
                      <button
                        type="button"
                        onClick={() => setShowQuickCalendarPopover(!showQuickCalendarPopover)}
                        className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs text-left cursor-pointer focus:outline-none transition-colors border ${
                          showQuickCalendarPopover ? 'border-blue-500 ring-2 ring-blue-500/10' : 'border-zinc-200 dark:border-zinc-800'
                        } ${theme.input}`}
                      >
                        <span className={resCheckIn ? "" : "text-zinc-400 dark:text-zinc-550"}>
                          {resCheckIn ? formatReadableDateTime(resCheckIn) : "Select check-in date"}
                        </span>
                        <Calendar className="w-4 h-4 text-zinc-400" />
                      </button>
                    </div>

                    <div>
                      <label className="block text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-zinc-400 mb-1.5 font-bold">
                        Check-Out Date & Time *
                      </label>
                      <button
                        type="button"
                        onClick={() => setShowQuickCalendarPopover(!showQuickCalendarPopover)}
                        className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs text-left cursor-pointer focus:outline-none transition-colors border ${
                          showQuickCalendarPopover ? 'border-blue-500 ring-2 ring-blue-500/10' : 'border-zinc-200 dark:border-zinc-800'
                        } ${theme.input}`}
                      >
                        <span className={resCheckOut ? "" : "text-zinc-400 dark:text-zinc-550"}>
                          {resCheckOut ? formatReadableDateTime(resCheckOut) : "Select check-out date"}
                        </span>
                        <Calendar className="w-4 h-4 text-zinc-400" />
                      </button>
                    </div>
                  </div>

                  {showQuickCalendarPopover && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center pointer-events-auto">
                      {/* Dark Backdrop dimming layer */}
                      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setShowQuickCalendarPopover(false)} />
                      
                      {/* Active Calendar Content Box */}
                      <div className="relative z-50 w-[95%] max-w-sm rounded-2xl p-4 shadow-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-4 animate-in fade-in zoom-in-95 duration-150">
                        <div className="flex justify-between items-center pb-2 border-b border-zinc-100 dark:border-zinc-800">
                          <div className="text-[10px] font-semibold text-zinc-500 dark:text-zinc-400">
                            {!resRoomId ? (
                              <span className="text-amber-500 font-bold">⚠ Select a room above to show live availability</span>
                            ) : (
                              <span className="text-emerald-500 font-bold">✓ Showing live room availability</span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => setShowQuickCalendarPopover(false)}
                            className="px-2 py-1 text-[10px] font-bold text-zinc-500 dark:text-zinc-400 hover:text-blue-500 border border-zinc-200 dark:border-zinc-800 rounded-lg hover:border-blue-500 transition-colors cursor-pointer"
                          >
                            Done
                          </button>
                        </div>

                        <RoomBookingCalendar
                          roomId={resRoomId}
                          bookings={bookings}
                          checkInDate={resCheckIn}
                          checkOutDate={resCheckOut}
                          onDatesChange={(inDate, outDate) => {
                            let finalIn = inDate;
                            let finalOut = outDate;
                            
                            if (inDate) {
                              finalIn = `${inDate.split('T')[0]}T${globalCheckInTime}`;
                            }
                            if (outDate) {
                              finalOut = `${outDate.split('T')[0]}T${globalCheckOutTime}`;
                            }

                            setResCheckIn(finalIn);
                            setResCheckOut(finalOut);
                          }}
                          isDarkMode={isDarkMode}
                        />

                        <div className="grid grid-cols-2 gap-3 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                          <div>
                            <label className="block text-[10px] font-mono uppercase tracking-wider text-slate-500 dark:text-zinc-400 mb-1 font-bold flex items-center gap-1">
                              Check-In Time <span className="text-zinc-400 dark:text-zinc-550">(Locked)</span>
                            </label>
                            <input
                              type="time"
                              disabled={true}
                              value={globalCheckInTime}
                              className={`block w-full px-2.5 py-1.5 rounded-lg text-xs focus:outline-none transition-colors border opacity-60 cursor-not-allowed ${
                                isDarkMode 
                                  ? 'bg-zinc-950 border-zinc-850 text-zinc-400' 
                                  : 'bg-slate-100 border-slate-200 text-slate-500 shadow-xs'
                              }`}
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-mono uppercase tracking-wider text-slate-500 dark:text-zinc-400 mb-1 font-bold flex items-center gap-1">
                              Check-Out Time <span className="text-zinc-400 dark:text-zinc-550">(Locked)</span>
                            </label>
                            <input
                              type="time"
                              disabled={true}
                              value={globalCheckOutTime}
                              className={`block w-full px-2.5 py-1.5 rounded-lg text-xs focus:outline-none transition-colors border opacity-60 cursor-not-allowed ${
                                isDarkMode 
                                  ? 'bg-zinc-950 border-zinc-850 text-zinc-400' 
                                  : 'bg-slate-100 border-slate-200 text-slate-500 shadow-xs'
                              }`}
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                <div>
                  <label className={`block text-xs font-mono uppercase tracking-wider mb-1.5 ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>
                    Payment Status
                  </label>
                  <select
                    value={resPayment}
                    onChange={(e) => setResPayment(e.target.value as PaymentStatus)}
                    className={`block w-full px-3 py-2.5 rounded-xl text-xs focus:outline-none transition-colors ${theme.input}`}
                  >
                    <option value="Paid">Paid In Full</option>
                    <option value="Partial">Partial Deposit Paid</option>
                    <option value="Unpaid">Unpaid / Cash on Checkout</option>
                  </select>
                </div>

                {resError && (
                  <div className="p-3 bg-red-950/40 border border-red-900 text-xs text-red-400 rounded-xl font-mono">
                    ⚠ {resError}
                  </div>
                )}

                <div className="flex gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowQuickCheckInModal(false)}
                    className={`flex-1 py-2.5 rounded-xl font-bold text-xs transition-all cursor-pointer ${
                      isDarkMode 
                        ? 'bg-zinc-950 hover:bg-zinc-850 border border-zinc-800 text-zinc-400' 
                        : 'bg-white hover:bg-slate-50 border border-slate-200 text-slate-600 shadow-xs'
                    }`}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl text-xs transition-all cursor-pointer flex items-center justify-center gap-2"
                  >
                    <UserCheck className="w-4 h-4" /> Initialize
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* --- GUEST PROFILE QUICK-VIEW MODAL --- */}
      <AnimatePresence>
        {showGuestModal && (
          <div className="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-50 backdrop-blur-sm">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className={`border rounded-3xl p-6 w-full max-w-md shadow-2xl relative max-h-[90vh] overflow-y-auto ${
                isDarkMode ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-slate-200'
              }`}
            >
              <button
                onClick={() => setShowGuestModal(false)}
                className={`absolute top-5 right-5 p-1.5 rounded-lg transition-all cursor-pointer ${
                  isDarkMode ? 'hover:bg-zinc-800 text-zinc-500 hover:text-white' : 'hover:bg-slate-100 text-slate-500 hover:text-slate-800'
                }`}
              >
                <X className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-2 mb-4">
                <UserCheck className={`w-5 h-5 ${isDarkMode ? 'text-blue-400' : 'text-blue-600'}`} />
                <h3 className={`text-lg font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                  Guest Profile
                </h3>
              </div>

              {(() => {
                const allBookings = getBookings().filter(b => b.guestName === selectedGuestName);
                const latestContact = allBookings.length > 0 ? allBookings[0].guestContact : 'Unknown';
                const totalStays = allBookings.length;
                const lifetimeSpend = allBookings.reduce((sum, b) => sum + b.totalPrice, 0);

                return (
                  <div className="space-y-4">
                    <div className={`p-4 rounded-2xl border ${isDarkMode ? 'bg-zinc-950 border-zinc-850' : 'bg-slate-50 border-slate-200'}`}>
                      <h4 className={`text-sm font-bold mb-1 ${isDarkMode ? 'text-zinc-200' : 'text-slate-800'}`}>{selectedGuestName}</h4>
                      <p className={`text-xs font-mono mb-3 ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>{latestContact}</p>
                      
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <span className={`block text-[10px] font-mono uppercase ${isDarkMode ? 'text-zinc-500' : 'text-slate-400'}`}>Lifetime Stays</span>
                          <span className={`block text-lg font-bold font-mono ${isDarkMode ? 'text-zinc-300' : 'text-slate-700'}`}>{totalStays}</span>
                        </div>
                        <div>
                          <span className={`block text-[10px] font-mono uppercase ${isDarkMode ? 'text-zinc-500' : 'text-slate-400'}`}>Lifetime Spend</span>
                          <span className={`block text-lg font-bold font-mono text-emerald-500`}>GH₵{lifetimeSpend.toFixed(2)}</span>
                        </div>
                      </div>
                    </div>

                    <div>
                      <h4 className={`text-xs font-mono uppercase tracking-widest mb-2 font-bold ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>
                        Multi-Lodge History
                      </h4>
                      <div className="space-y-2">
                        {allBookings.map(b => (
                          <div key={b.id} className={`p-3 rounded-xl border flex justify-between items-center ${isDarkMode ? 'bg-zinc-950/50 border-zinc-800' : 'bg-white border-slate-100 shadow-xs'}`}>
                            <div>
                              <div className="flex items-center gap-1.5 mb-1">
                                <span className={`text-[9px] px-1.5 py-0.5 rounded font-mono font-bold uppercase ${b.branch === 'Annex' ? 'bg-blue-500/10 text-blue-500' : 'bg-indigo-500/10 text-indigo-500'}`}>
                                  {b.branch}
                                </span>
                                <span className={`text-xs font-bold ${isDarkMode ? 'text-zinc-300' : 'text-slate-700'}`}>Room {b.roomNumber}</span>
                              </div>
                              <div className={`text-[10px] font-mono ${isDarkMode ? 'text-zinc-500' : 'text-slate-400'}`}>
                                {b.checkInDate.split('T')[0]} - {b.checkOutDate.split('T')[0]}
                              </div>
                            </div>
                            <div className="text-right">
                              <span className={`block text-xs font-bold font-mono ${isDarkMode ? 'text-zinc-300' : 'text-slate-700'}`}>GH₵{b.totalPrice.toFixed(2)}</span>
                              <span className={`text-[9px] font-bold font-mono uppercase ${b.status === 'CheckedOut' ? 'text-emerald-500' : b.status === 'CheckedIn' ? 'text-blue-500' : 'text-red-500'}`}>{b.status}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })()}

            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* --- MAINTENANCE REPORT MODAL --- */}
      <AnimatePresence>
        {showMaintenanceModal && (
          <div className="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-50 backdrop-blur-sm">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className={`border rounded-3xl p-6 w-full max-w-2xl shadow-2xl relative max-h-[90vh] overflow-y-auto ${
                isDarkMode ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-slate-200'
              }`}
            >
              <button
                onClick={() => setShowMaintenanceModal(false)}
                className={`absolute top-5 right-5 p-1.5 rounded-lg transition-all cursor-pointer ${
                  isDarkMode ? 'hover:bg-zinc-800 text-zinc-500 hover:text-white' : 'hover:bg-slate-100 text-slate-500 hover:text-slate-800'
                }`}
              >
                <X className="w-4 h-4" />
              </button>

              <div className={`flex items-center gap-2 mb-1.5 ${isDarkMode ? 'text-amber-400' : 'text-amber-600'}`}>
                <Wrench className="w-5 h-5" />
                <h3 className={`text-lg font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                  Maintenance Report
                </h3>
              </div>
              <p className={`text-xs mb-6 ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>
                Rooms currently marked as "Under Maintenance" and their reported issues.
              </p>

              {rooms.filter(r => r.status === 'Maintenance').length === 0 ? (
                <div className={`border rounded-2xl p-8 flex flex-col items-center justify-center text-center ${isDarkMode ? 'bg-zinc-950/50 border-zinc-800/50' : 'bg-slate-50 border-slate-200'}`}>
                  <div className={`w-16 h-16 rounded-full flex items-center justify-center mb-4 ${isDarkMode ? 'bg-zinc-900 text-zinc-700' : 'bg-white text-slate-300 shadow-sm'}`}>
                    <CheckCircle className="w-8 h-8" />
                  </div>
                  <h4 className={`text-sm font-bold mb-1 ${isDarkMode ? 'text-zinc-300' : 'text-slate-700'}`}>All Clear</h4>
                  <p className={`text-xs max-w-[250px] ${isDarkMode ? 'text-zinc-500' : 'text-slate-500'}`}>There are currently no rooms under maintenance. Everything is fully operational.</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {rooms.filter(r => r.status === 'Maintenance').map(room => (
                    <div key={room.id} className={`border rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 ${isDarkMode ? 'bg-zinc-950 border-zinc-850' : 'bg-white border-slate-200 shadow-sm'}`}>
                      <div className="flex items-center gap-4">
                        <div className={`w-12 h-12 rounded-xl flex items-center justify-center font-mono font-bold text-lg shrink-0 ${isDarkMode ? 'bg-amber-500/10 text-amber-500 border border-amber-500/20' : 'bg-amber-50 text-amber-600 border border-amber-200'}`}>
                          {room.roomNumber}
                        </div>
                        <div>
                          <div className={`font-bold text-sm ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>Room {room.roomNumber} ({room.roomType})</div>
                          <div className={`text-[11px] mt-0.5 ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>
                            Reported Issue: {room.description && room.description !== '' ? room.description : 'Pending inspection. General maintenance block applied.'}
                          </div>
                        </div>
                      </div>
                      
                      <button 
                        onClick={() => handleToggleMaintenance(room)}
                        className={`px-4 py-2 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer ${isDarkMode ? 'bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20' : 'bg-emerald-50 text-emerald-600 hover:bg-emerald-100'}`}
                      >
                        Mark as Resolved
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* --- SIGN OUT CONFIRMATION MODAL --- */}
      <AnimatePresence>
        {showSignOutModal && (
          <div className="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-50 backdrop-blur-sm">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className={`border rounded-3xl p-6 w-full max-w-sm shadow-2xl relative ${
                isDarkMode ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-slate-200'
              }`}
            >
              <button
                onClick={() => setShowSignOutModal(false)}
                className={`absolute top-5 right-5 p-1.5 rounded-lg transition-all cursor-pointer ${
                  isDarkMode ? 'hover:bg-zinc-800 text-zinc-500 hover:text-white' : 'hover:bg-slate-100 text-slate-500 hover:text-slate-800'
                }`}
              >
                <X className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-3 mb-3">
                <div className={`p-2 rounded-xl ${isDarkMode ? 'bg-red-500/10 text-red-400' : 'bg-red-50 text-red-600'}`}>
                  <LogOut className="w-5 h-5" />
                </div>
                <h3 className={`text-lg font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                  Sign Out Shift?
                </h3>
              </div>
              
              <p className={`text-sm mb-6 ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>
                Are you sure you want to end your shift? Please ensure all active check-ins and check-outs have been logged properly.
              </p>

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setShowSignOutModal(false)}
                  className={`flex-1 py-2.5 rounded-xl font-bold text-xs transition-all cursor-pointer ${
                    isDarkMode 
                      ? 'bg-zinc-950 hover:bg-zinc-850 border border-zinc-800 text-zinc-400' 
                      : 'bg-white hover:bg-slate-50 border border-slate-200 text-slate-600 shadow-xs'
                  }`}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowSignOutModal(false);
                    onLogout();
                  }}
                  className="flex-1 py-2.5 bg-red-500 hover:bg-red-600 text-white font-bold rounded-xl text-xs transition-all cursor-pointer shadow-md shadow-red-500/20"
                >
                  Confirm Sign Out
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* --- WALK-IN ACTIVITY BILLING MODAL --- */}
      <AnimatePresence>
        {showWalkInModal && (
          <div className="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-50 backdrop-blur-sm">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className={`border rounded-3xl p-6 w-full max-w-2xl shadow-2xl relative max-h-[90vh] overflow-y-auto scrollbar-thin scroll-smooth ${
                theme.tableContainer
              }`}
            >
              <button
                type="button"
                onClick={() => setShowWalkInModal(false)}
                className={`absolute top-5 right-5 p-1.5 rounded-lg transition-all cursor-pointer ${
                  isDarkMode ? 'hover:bg-zinc-800 text-zinc-500 hover:text-white' : 'hover:bg-slate-100 text-slate-500 hover:text-slate-800'
                }`}
              >
                <X className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-3 mb-1">
                <div className={`p-2 rounded-xl ${isDarkMode ? 'bg-emerald-500/10 text-emerald-400' : 'bg-emerald-50 text-emerald-600'}`}>
                  <Receipt className="w-5 h-5" />
                </div>
                <h3 className={`text-lg font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                  Walk-In Activity Billing
                </h3>
              </div>
              <p className={`text-xs mb-6 ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>
                Fast-track billing console for non-resident activities. All charges are flat and tax-exempt.
              </p>

              <form onSubmit={handleSaveWalkIn} className="space-y-6 text-xs">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Guest Full Name */}
                  <div className="space-y-1.5">
                    <label className={`block text-[10px] font-mono uppercase tracking-wider font-bold ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>
                      Guest Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={walkInGuestName}
                      onChange={(e) => setWalkInGuestName(e.target.value)}
                      placeholder="e.g. John Mahama"
                      className={`block w-full px-3.5 py-2.5 rounded-xl text-xs focus:outline-none transition-colors ${theme.input}`}
                    />
                  </div>

                  {/* Guest Phone Number */}
                  <div className="space-y-1.5">
                    <label className={`block text-[10px] font-mono uppercase tracking-wider font-bold ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>
                      Guest Phone Number (Optional)
                    </label>
                    <input
                      type="text"
                      value={walkInGuestPhone}
                      onChange={(e) => setWalkInGuestPhone(e.target.value)}
                      placeholder="e.g. +233..."
                      className={`block w-full px-3.5 py-2.5 rounded-xl text-xs focus:outline-none transition-colors ${theme.input}`}
                    />
                  </div>

                  {/* Service / Activity selection */}
                  <div className="space-y-1.5">
                    <label className={`block text-[10px] font-mono uppercase tracking-wider font-bold ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>
                      Service / Activity *
                    </label>
                    <select
                      value={walkInServiceType}
                      onChange={(e) => {
                        const val = e.target.value;
                        setWalkInServiceType(val);
                        // find item in catalog
                        const matched = activityCatalog.find(item => item.name === val);
                        if (matched) {
                          setWalkInTotalCharged(matched.price.toString());
                          if (walkInPaymentStatus === 'Paid') {
                            setWalkInAmountPaid(matched.price.toString());
                          } else {
                            setWalkInAmountPaid((matched.price / 2).toString());
                          }
                        } else {
                          // Fallback pricing if catalog item not found
                          if (val === 'Photography Session') {
                            setWalkInTotalCharged('200');
                            setWalkInAmountPaid(walkInPaymentStatus === 'Paid' ? '200' : '100');
                          } else if (val === 'Pool Pass Daily') {
                            setWalkInTotalCharged('50');
                            setWalkInAmountPaid(walkInPaymentStatus === 'Paid' ? '50' : '25');
                          } else if (val === 'Events Space Daily') {
                            setWalkInTotalCharged('500');
                            setWalkInAmountPaid(walkInPaymentStatus === 'Paid' ? '500' : '250');
                          } else {
                            setWalkInTotalCharged('100');
                            setWalkInAmountPaid(walkInPaymentStatus === 'Paid' ? '100' : '50');
                          }
                        }
                      }}
                      className={`block w-full px-3 py-2.5 rounded-xl text-xs focus:outline-none transition-colors border cursor-pointer ${theme.input}`}
                    >
                      {activityCatalog.length > 0 ? (
                        activityCatalog.map((item) => (
                          <option key={item.id} value={item.name}>
                            {item.name} (₵{item.price.toFixed(2)})
                          </option>
                        ))
                      ) : (
                        <>
                          <option value="Photography Session">Photography Session (₵200)</option>
                          <option value="Pool Pass Daily">Pool Pass Daily (₵50)</option>
                          <option value="Events Space Daily">Events Space Daily (₵500)</option>
                          <option value="Auxiliary Services">Auxiliary Services (₵100)</option>
                        </>
                      )}
                    </select>
                  </div>

                  {/* Payment Status */}
                  <div className="space-y-1.5">
                    <label className={`block text-[10px] font-mono uppercase tracking-wider font-bold ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>
                      Payment Status *
                    </label>
                    <select
                      value={walkInPaymentStatus}
                      onChange={(e) => {
                        const val = e.target.value as 'Paid' | 'Partial';
                        setWalkInPaymentStatus(val);
                        if (val === 'Paid') {
                          setWalkInAmountPaid(walkInTotalCharged);
                        } else {
                          setWalkInAmountPaid((Number(walkInTotalCharged) / 2).toString());
                        }
                      }}
                      className={`block w-full px-3 py-2.5 rounded-xl text-xs focus:outline-none transition-colors border cursor-pointer ${theme.input}`}
                    >
                      <option value="Paid">Fully Paid</option>
                      <option value="Partial">Partial Deposit</option>
                    </select>
                  </div>

                  {/* Total Price (GH₵) */}
                  <div className="space-y-1.5">
                    <label className={`block text-[10px] font-mono uppercase tracking-wider font-bold ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>
                      Total Price (GH₵) [Catalog Standard Price]
                    </label>
                    <input
                      type="number"
                      required
                      disabled
                      readOnly
                      value={walkInTotalCharged}
                      placeholder="200"
                      className={`block w-full px-3.5 py-2.5 rounded-xl text-xs focus:outline-none transition-colors opacity-60 bg-zinc-100 dark:bg-zinc-800 ${theme.input}`}
                    />
                  </div>

                  {/* Amount Paid (GH₵) */}
                  <div className="space-y-1.5">
                    <label className={`block text-[10px] font-mono uppercase tracking-wider font-bold ${isDarkMode ? 'text-zinc-400' : 'text-slate-500'}`}>
                      Amount Paid (GH₵) *
                    </label>
                    <input
                      type="number"
                      required
                      value={walkInAmountPaid}
                      onChange={(e) => setWalkInAmountPaid(e.target.value)}
                      placeholder="200"
                      className={`block w-full px-3.5 py-2.5 rounded-xl text-xs focus:outline-none transition-colors ${theme.input}`}
                    />
                  </div>
                </div>

                <div className="w-full text-[10px] font-bold text-slate-500 uppercase tracking-wider bg-slate-100 border border-slate-200 py-2.5 rounded-lg text-center dark:bg-zinc-900/40 dark:border-zinc-800">
                  All charges are flat and tax-exempt
                </div>

                {walkInError && (
                  <div className="p-3 bg-red-950/40 border border-red-900 text-xs text-red-400 rounded-xl font-mono whitespace-pre-line">
                    ⚠ {walkInError}
                  </div>
                )}

                <div className="flex gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowWalkInModal(false)}
                    className={`flex-1 py-2.5 rounded-xl font-bold text-xs transition-all cursor-pointer ${
                      isDarkMode 
                        ? 'bg-zinc-950 hover:bg-zinc-850 border border-zinc-800 text-zinc-400' 
                        : 'bg-white hover:bg-slate-50 border border-slate-200 text-slate-600 shadow-xs'
                    }`}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingWalkIn}
                    className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl text-xs transition-all cursor-pointer shadow-md shadow-emerald-500/20 disabled:opacity-50"
                  >
                    {isSavingWalkIn ? 'Saving Entry...' : 'Process Transaction'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

    </div>
  );
}
