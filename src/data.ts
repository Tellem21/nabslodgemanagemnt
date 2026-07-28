/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { User, Room, Booking, AuditLog, Branch, RoomStatus, BookingStatus, PaymentStatus, Role } from './types';
import { db } from './firebase';
import { collection, getDocs, doc, setDoc } from 'firebase/firestore';

const USERS_KEY = 'nabslodge_users';
const ROOMS_KEY = 'nabslodge_rooms';
const BOOKINGS_KEY = 'nabslodge_bookings';
const LOGS_KEY = 'nabslodge_logs';

// Helper to generate IDs
const generateId = () => Math.random().toString(36).substring(2, 11);

// Helper to get formatted local date-time string
export const getFormattedDateTime = () => {
  const now = new Date();
  return now.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true
  });
};

// Initial Seed Data
const initialUsers: User[] = [
  {
    id: 'user_mgr_1',
    email: 'manager@nabslodge.com',
    password: 'password', // Standard plain-text password for simulation simplicity
    name: 'Chief Sualah Tellem',
    role: 'Manager',
    createdAt: 'Jul 10, 2026, 09:00:00 AM'
  },
  {
    id: 'user_rec_1',
    email: 'annex_rec@nabslodge.com',
    password: 'password123',
    name: 'Amara Koffi',
    role: 'Receptionist',
    branch: 'Annex',
    createdAt: 'Jul 11, 2026, 10:15:00 AM'
  },
  {
    id: 'user_rec_2',
    email: 'ayigya_rec@nabslodge.com',
    password: 'password456',
    name: 'Kwame Mensah',
    role: 'Receptionist',
    branch: 'Ayigya',
    createdAt: 'Jul 12, 2026, 02:30:00 PM'
  }
];

const initialRooms: Room[] = [
  // Annex Branch (Standard, cozy aesthetic, near central Kumasi)
  {
    id: 'room_annex_101',
    roomNumber: '101',
    roomType: 'Single Standard',
    price: 350,
    status: 'Available',
    branch: 'Annex',
    amenities: ['High-Speed Wi-Fi', 'Air Conditioning', 'Flat-screen TV'],
    description: 'Cozy and quiet single room suitable for single travelers.',
    maxGuests: 1
  },
  {
    id: 'room_annex_102',
    roomNumber: '102',
    roomType: 'Double Deluxe',
    price: 550,
    status: 'Occupied',
    branch: 'Annex',
    amenities: ['High-Speed Wi-Fi', 'Air Conditioning', 'Flat-screen TV', 'Mini Fridge', 'Balcony'],
    description: 'Spacious double bed deluxe room with a wonderful sunset view balcony.',
    maxGuests: 2
  },
  {
    id: 'room_annex_103',
    roomNumber: '103',
    roomType: 'Executive Suite',
    price: 850,
    status: 'Maintenance',
    branch: 'Annex',
    amenities: ['High-Speed Wi-Fi', 'Air Conditioning', 'Smart TV', 'Mini Bar', 'Bathtub', 'Balcony', 'Breakfast Included'],
    description: 'Luxury suite featuring executive amenities and exclusive lounge access.',
    maxGuests: 3
  },
  // Ayigya Branch (Close to KNUST campus, high demand for business & academics)
  {
    id: 'room_ayigya_201',
    roomNumber: '201',
    roomType: 'Single Standard',
    price: 400,
    status: 'Available',
    branch: 'Ayigya',
    amenities: ['High-Speed Wi-Fi', 'Air Conditioning', 'Desk & Study Lamp'],
    description: 'Fitted with academic study equipment, perfect for business trips and researchers.',
    maxGuests: 1
  },
  {
    id: 'room_ayigya_202',
    roomNumber: '202',
    roomType: 'Double Deluxe',
    price: 600,
    status: 'Occupied',
    branch: 'Ayigya',
    amenities: ['High-Speed Wi-Fi', 'Air Conditioning', 'Flat-screen TV', 'Mini Fridge', 'Desk & Lounge Chair'],
    description: 'Premium double room optimized for dual occupancy and absolute relaxation.',
    maxGuests: 2
  },
  {
    id: 'room_ayigya_203',
    roomNumber: '203',
    roomType: 'VIP Presidential Suite',
    price: 1200,
    status: 'Available',
    branch: 'Ayigya',
    amenities: ['High-Speed Wi-Fi', 'Central AC', '65" Smart TV', 'Premium Mini Bar', 'Jacuzzi', 'Workstation', 'Complimentary Buffet'],
    description: 'The absolute height of luxury in Kumasi, complete with a private jacuzzi.',
    maxGuests: 4
  }
];

const initialBookings: Booking[] = [
  {
    id: 'book_1',
    roomId: 'room_annex_102',
    roomNumber: '102',
    branch: 'Annex',
    guestName: 'Dr. Ellen Boakye',
    guestContact: '+233 24 555 1234',
    checkInDate: '2026-07-13',
    checkOutDate: '2026-07-16',
    status: 'CheckedIn',
    totalPrice: 1650, // 3 nights @ 550
    paymentStatus: 'Paid',
    receptionistId: 'user_rec_1',
    receptionistName: 'Amara Koffi',
    createdAt: 'Jul 13, 2026, 01:22:15 PM'
  },
  {
    id: 'book_2',
    roomId: 'room_ayigya_202',
    roomNumber: '202',
    branch: 'Ayigya',
    guestName: 'Prof. Emmanuel Baah',
    guestContact: '+233 50 111 9876',
    checkInDate: '2026-07-14',
    checkOutDate: '2026-07-18',
    status: 'CheckedIn',
    totalPrice: 2400, // 4 nights @ 600
    paymentStatus: 'Partial',
    receptionistId: 'user_rec_2',
    receptionistName: 'Kwame Mensah',
    createdAt: 'Jul 14, 2026, 11:05:40 AM'
  },
  {
    id: 'book_3',
    roomId: 'room_annex_101',
    roomNumber: '101',
    branch: 'Annex',
    guestName: 'Yaa Konadu',
    guestContact: '+233 20 444 8888',
    checkInDate: '2026-07-08',
    checkOutDate: '2026-07-11',
    status: 'CheckedOut',
    totalPrice: 1050, // 3 nights @ 350
    paymentStatus: 'Paid',
    receptionistId: 'user_rec_1',
    receptionistName: 'Amara Koffi',
    createdAt: 'Jul 08, 2026, 03:40:11 PM',
    actualCheckOutDate: 'Jul 11, 2026, 11:15:00 AM'
  }
];

const initialLogs: AuditLog[] = [
  {
    id: 'log_1',
    timestamp: 'Jul 10, 2026, 09:00:00 AM',
    userId: 'user_mgr_1',
    userName: 'Chief Sualah Tellem',
    userRole: 'Manager',
    branch: 'Global',
    action: 'Database Initialization',
    details: 'System db successfully launched with initial seed templates.'
  },
  {
    id: 'log_2',
    timestamp: 'Jul 11, 2026, 10:15:00 AM',
    userId: 'user_mgr_1',
    userName: 'Chief Sualah Tellem',
    userRole: 'Manager',
    branch: 'Global',
    action: 'Create Receptionist Account',
    details: 'Created account for Amara Koffi assigned to Nabslodge Annex.'
  },
  {
    id: 'log_3',
    timestamp: 'Jul 12, 2026, 02:30:00 PM',
    userId: 'user_mgr_1',
    userName: 'Chief Sualah Tellem',
    userRole: 'Manager',
    branch: 'Global',
    action: 'Create Receptionist Account',
    details: 'Created account for Kwame Mensah assigned to Nabslodge Ayigya.'
  },
  {
    id: 'log_4',
    timestamp: 'Jul 13, 2026, 01:22:15 PM',
    userId: 'user_rec_1',
    userName: 'Amara Koffi',
    userRole: 'Receptionist',
    branch: 'Annex',
    action: 'Check-in Guest: Dr. Ellen Boakye',
    details: 'Checked into Room 102 (Annex). Total Cost: GH₵1,650.00. Paid in full.'
  },
  {
    id: 'log_5',
    timestamp: 'Jul 14, 2026, 11:05:40 AM',
    userId: 'user_rec_2',
    userName: 'Kwame Mensah',
    userRole: 'Receptionist',
    branch: 'Ayigya',
    action: 'Check-in Guest: Prof. Emmanuel Baah',
    details: 'Checked into Room 202 (Ayigya). Total Cost: GH₵2,400.00. Partial deposit paid.'
  }
];

// DB Accessors
export const getUsers = (): User[] => {
  const data = localStorage.getItem(USERS_KEY);
  if (!data) {
    localStorage.setItem(USERS_KEY, JSON.stringify(initialUsers));
    return initialUsers;
  }
  let parsed = JSON.parse(data);
  // Migration for old schema without email
  let migrated = false;
  parsed = parsed.map((u: any) => {
    if (!u.email) {
      migrated = true;
      if (u.name === 'Chief Sualah Tellem' || u.id === 'user_mgr_1') {
        u.email = 'manager@nabslodge.com';
      } else if (u.name === 'Amara Koffi' || u.branch === 'Annex') {
        u.email = 'annex_rec@nabslodge.com';
      } else if (u.name === 'Kwame Mensah' || u.branch === 'Ayigya') {
        u.email = 'ayigya_rec@nabslodge.com';
      } else {
        u.email = 'receptionist@nabslodge.com'; // fallback
      }
    }
    return u;
  });
  if (migrated) {
    saveUsers(parsed);
  }
  return parsed;
};

export const saveUsers = (users: User[]) => {
  localStorage.setItem(USERS_KEY, JSON.stringify(users));
};

export const getRooms = (): Room[] => {
  const data = localStorage.getItem(ROOMS_KEY);
  if (!data) {
    localStorage.setItem(ROOMS_KEY, JSON.stringify(initialRooms));
    return initialRooms;
  }
  return JSON.parse(data);
};

export const saveRooms = (rooms: Room[]) => {
  localStorage.setItem(ROOMS_KEY, JSON.stringify(rooms));
};

export const getBookings = (): Booking[] => {
  const data = localStorage.getItem(BOOKINGS_KEY);
  if (!data) {
    localStorage.setItem(BOOKINGS_KEY, JSON.stringify(initialBookings));
    return initialBookings;
  }
  return JSON.parse(data);
};

export const saveBookings = (bookings: Booking[]) => {
  localStorage.setItem(BOOKINGS_KEY, JSON.stringify(bookings));
};

export const getLogs = (): AuditLog[] => {
  const data = localStorage.getItem(LOGS_KEY);
  if (!data) {
    localStorage.setItem(LOGS_KEY, JSON.stringify(initialLogs));
    return initialLogs;
  }
  const parsed: AuditLog[] = JSON.parse(data);
  // Sort descending by timestamp/date representation
  return parsed.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
};

export const saveLogs = (logs: AuditLog[]) => {
  localStorage.setItem(LOGS_KEY, JSON.stringify(logs));
};

// Initialize DB safely
export const initializeDb = () => {
  getUsers();
  getRooms();
  getBookings();
  getLogs();
};

let isSeedingRunning = false;

export const seedDatabase = async (force = false) => {
  const cacheKey = 'nabslodge_db_seeded';
  const cachedTime = localStorage.getItem(cacheKey);
  const now = Date.now();

  // If seeded recently (within 15 mins), resolve immediately (stale cache)
  if (!force && cachedTime && (now - Number(cachedTime) < 15 * 60 * 1000)) {
    console.log("[SWR Cache] Database seed/verification was checked recently. Skipping query.");
    return;
  }

  if (isSeedingRunning) return;
  isSeedingRunning = true;

  try {
    const roomsSnap = await getDocs(collection(db, 'rooms'));
    if (roomsSnap.empty) {
      console.log("Firestore rooms empty. Seeding...");
      for (const room of initialRooms) {
        await setDoc(doc(db, 'rooms', room.id), room);
      }
    }

    const bookingsSnap = await getDocs(collection(db, 'bookings'));
    if (bookingsSnap.empty) {
      console.log("Firestore bookings empty. Seeding...");
      for (const booking of initialBookings) {
        await setDoc(doc(db, 'bookings', booking.id), booking);
      }
    }

    const logsSnap = await getDocs(collection(db, 'auditLogs'));
    if (logsSnap.empty) {
      console.log("Firestore auditLogs empty. Seeding...");
      for (const log of initialLogs) {
        await setDoc(doc(db, 'auditLogs', log.id), log);
      }
    }

    const usersSnap = await getDocs(collection(db, 'users'));
    if (usersSnap.empty) {
      console.log("Firestore users empty. Seeding...");
      for (const user of initialUsers) {
        await setDoc(doc(db, 'users', user.id), {
          email: user.email,
          name: user.name,
          role: user.role.toLowerCase(), // Store as lowercase role to match auth conventions
          branch: user.branch || 'Global',
          createdAt: user.createdAt
        });
      }
    }
    localStorage.setItem(cacheKey, String(Date.now()));
    console.log("Firestore database fully verified and synchronized.");
  } catch (err) {
    console.warn("[SWR Cache] Firestore database verification/seeding deferred (offline or permission pending):", err);
  } finally {
    isSeedingRunning = false;
  }
};

// Log logger helper
export const addAuditLog = (
  userId: string,
  userName: string,
  userRole: Role,
  branch: Branch | 'Global',
  action: string,
  details?: string
): AuditLog => {
  const logs = getLogs();
  const newLog: AuditLog = {
    id: `log_${generateId()}`,
    timestamp: getFormattedDateTime(),
    userId,
    userName,
    userRole,
    branch,
    action,
    details
  };
  logs.unshift(newLog); // Prepend so it's top of list
  saveLogs(logs);
  return newLog;
};

// Authenticate a user
export const authenticateUser = (email: string, password?: string): { user?: User, error?: string } => {
  if (!email.includes('@')) {
    return { error: 'Invalid email format. Please provide a valid email address.' };
  }

  const users = getUsers();
  const foundByEmail = users.find(u => u.email.toLowerCase().trim() === email.toLowerCase().trim());
  
  if (!foundByEmail) {
    return { error: 'No account found with this email address.' };
  }

  if (foundByEmail.password !== password) {
    return { error: 'Incorrect password for this account.' };
  }

  if (!foundByEmail.role) {
    return { error: 'This account has no assigned role and cannot access the system.' };
  }

  // Generate a secure simulation log entry
  addAuditLog(
    foundByEmail.id,
    foundByEmail.name,
    foundByEmail.role,
    foundByEmail.branch || 'Global',
    'User Authentication',
    `User ${foundByEmail.name} logged in successfully.`
  );
  return { user: foundByEmail };
};

// --- CRUD FOR RECEPTIONIST ACCOUNTS (Manager only) ---

export const createReceptionist = (
  managerId: string,
  managerName: string,
  email: string,
  password?: string,
  name?: string,
  branch?: Branch,
  uid?: string
): { success: boolean; error?: string; user?: User } => {
  const users = getUsers();
  
  if (!email || !password || !name || !branch) {
    return { success: false, error: 'All receptionist parameters are required.' };
  }

  const normalizedEmail = email.toLowerCase().trim();
  const exists = users.some((u) => u.email.toLowerCase() === normalizedEmail);
  if (exists) {
    return { success: false, error: `Email "${email}" already exists in the system.` };
  }

  const newUser: User = {
    id: uid || `user_rec_${generateId()}`,
    email: normalizedEmail,
    password: password,
    name: name,
    role: 'Receptionist',
    branch: branch,
    createdAt: getFormattedDateTime()
  };

  users.push(newUser);
  saveUsers(users);

  addAuditLog(
    managerId,
    managerName,
    'Manager',
    'Global',
    'Create Receptionist Account',
    `Created receptionist "${name}" (${email}) for branch: Nabslodge ${branch}`
  );

  return { success: true, user: newUser };
};

export const updateReceptionist = (
  managerId: string,
  managerName: string,
  id: string,
  email: string,
  password?: string,
  name?: string,
  branch?: Branch
): { success: boolean; error?: string } => {
  const users = getUsers();
  const index = users.findIndex((u) => u.id === id);
  if (index === -1) {
    return { success: false, error: 'Receptionist not found.' };
  }

  if (!email || !password || !name || !branch) {
    return { success: false, error: 'All fields are required.' };
  }

  const normalizedEmail = email.toLowerCase().trim();
  const exists = users.some((u) => u.id !== id && u.email.toLowerCase() === normalizedEmail);
  if (exists) {
    return { success: false, error: `Email "${email}" is already taken.` };
  }

  const oldUser = users[index];
  users[index] = {
    ...oldUser,
    email: normalizedEmail,
    password,
    name,
    branch
  };

  saveUsers(users);

  addAuditLog(
    managerId,
    managerName,
    'Manager',
    'Global',
    'Update Receptionist Account',
    `Modified credentials/profile of "${name}" (${email}). Assigned branch: Nabslodge ${branch}`
  );

  return { success: true };
};

export const deleteReceptionist = (
  managerId: string,
  managerName: string,
  id: string
): { success: boolean; error?: string } => {
  const users = getUsers();
  const userToDelete = users.find((u) => u.id === id);
  if (!userToDelete) {
    return { success: false, error: 'Receptionist account not found.' };
  }

  const filtered = users.filter((u) => u.id !== id);
  saveUsers(filtered);

  addAuditLog(
    managerId,
    managerName,
    'Manager',
    'Global',
    'Delete Receptionist Account',
    `Permanently deleted receptionist account: "${userToDelete.name}" (${userToDelete.email})`
  );

  return { success: true };
};

// --- CRUD FOR ROOMS (Manager only) ---

export const createRoom = (
  managerId: string,
  managerName: string,
  roomNumber: string,
  roomType: string,
  price: number,
  branch: Branch,
  amenities: string[],
  description?: string,
  maxGuests?: number
): { success: boolean; error?: string; room?: Room } => {
  const rooms = getRooms();
  
  if (!roomNumber || !roomType || price <= 0 || !branch) {
    return { success: false, error: 'Invalid room details. Number, type, valid price, and branch are required.' };
  }

  // Ensure unique room number WITHIN the same branch
  const exists = rooms.some((r) => r.branch === branch && r.roomNumber === roomNumber);
  if (exists) {
    return { success: false, error: `Room ${roomNumber} already exists in the Nabslodge ${branch} branch.` };
  }

  const newRoom: Room = {
    id: `room_${branch.toLowerCase()}_${generateId()}`,
    roomNumber,
    roomType,
    price,
    status: 'Available',
    branch,
    amenities,
    description: description || '',
    maxGuests: maxGuests || 2
  };

  rooms.push(newRoom);
  saveRooms(rooms);

  addAuditLog(
    managerId,
    managerName,
    'Manager',
    'Global',
    'Create Room',
    `Added Room ${roomNumber} (${roomType}) in Nabslodge ${branch} at GH₵${price.toFixed(2)}/night.`
  );

  return { success: true, room: newRoom };
};

export const updateRoom = (
  userId: string,
  userName: string,
  userRole: Role,
  roomId: string,
  roomNumber: string,
  roomType: string,
  price: number,
  status: RoomStatus,
  branch: Branch,
  amenities: string[],
  description?: string,
  maxGuests?: number
): { success: boolean; error?: string } => {
  const rooms = getRooms();
  const index = rooms.findIndex((r) => r.id === roomId);
  if (index === -1) {
    return { success: false, error: 'Room not found.' };
  }

  // Validate number uniqueness if changing room number
  const exists = rooms.some(
    (r) => r.id !== roomId && r.branch === branch && r.roomNumber === roomNumber
  );
  if (exists) {
    return { success: false, error: `Room ${roomNumber} already exists in Nabslodge ${branch}.` };
  }

  const oldRoom = rooms[index];
  rooms[index] = {
    ...oldRoom,
    roomNumber,
    roomType,
    price,
    status,
    branch,
    amenities,
    description: description || '',
    maxGuests: maxGuests || 2
  };

  saveRooms(rooms);

  addAuditLog(
    userId,
    userName,
    userRole,
    userRole === 'Manager' ? 'Global' : branch,
    'Update Room Config',
    `Updated Room ${roomNumber} (${branch}) details. Status: ${status}, Price: GH₵${price.toFixed(2)}`
  );

  return { success: true };
};

export const deleteRoom = (
  managerId: string,
  managerName: string,
  roomId: string
): { success: boolean; error?: string } => {
  const rooms = getRooms();
  const roomToDelete = rooms.find((r) => r.id === roomId);
  if (!roomToDelete) {
    return { success: false, error: 'Room not found.' };
  }

  // Verify room is not currently occupied
  if (roomToDelete.status === 'Occupied') {
    return { success: false, error: 'Cannot delete an occupied room. Check out guests first.' };
  }

  const filtered = rooms.filter((r) => r.id !== roomId);
  saveRooms(filtered);

  addAuditLog(
    managerId,
    managerName,
    'Manager',
    'Global',
    'Delete Room',
    `Removed Room ${roomToDelete.roomNumber} from Nabslodge ${roomToDelete.branch} branch.`
  );

  return { success: true };
};

// --- BOOKING OPERATIONS (Receptionist primarily, or automated auditing) ---

export const createBooking = (
  receptionistId: string,
  receptionistName: string,
  branch: Branch,
  roomId: string,
  guestName: string,
  guestContact: string,
  checkInDate: string,
  checkOutDate: string,
  paymentStatus: PaymentStatus
): { success: boolean; error?: string; booking?: Booking } => {
  const rooms = getRooms();
  const roomIndex = rooms.findIndex((r) => r.id === roomId);
  
  if (roomIndex === -1) {
    return { success: false, error: 'Room does not exist.' };
  }

  const room = rooms[roomIndex];
  if (room.branch !== branch) {
    return { success: false, error: 'Unauthorized: Room belongs to another branch.' };
  }

  if (room.status !== 'Available') {
    return { success: false, error: `Room ${room.roomNumber} is currently ${room.status} and cannot be booked.` };
  }

  // Calculate nights
  const start = new Date(checkInDate);
  const end = new Date(checkOutDate);
  const diffTime = end.getTime() - start.getTime();
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  
  if (diffDays <= 0) {
    return { success: false, error: 'Check-out date must be after check-in date.' };
  }

  const totalPrice = room.price * diffDays;

  const newBooking: Booking = {
    id: `book_${generateId()}`,
    roomId,
    roomNumber: room.roomNumber,
    branch,
    guestName,
    guestContact,
    checkInDate,
    checkOutDate,
    status: 'CheckedIn',
    totalPrice,
    paymentStatus,
    receptionistId,
    receptionistName,
    createdAt: getFormattedDateTime()
  };

  // Update room status to Occupied
  rooms[roomIndex].status = 'Occupied';
  saveRooms(rooms);

  // Add booking
  const bookings = getBookings();
  bookings.push(newBooking);
  saveBookings(bookings);

  addAuditLog(
    receptionistId,
    receptionistName,
    'Receptionist',
    branch,
    `Check-in Guest: ${guestName}`,
    `Room: ${room.roomNumber}, Nights: ${diffDays}, Price: GH₵${totalPrice.toFixed(2)}, Payment: ${paymentStatus}`
  );

  return { success: true, booking: newBooking };
};

export const checkoutBooking = (
  receptionistId: string,
  receptionistName: string,
  bookingId: string,
  nextRoomStatus: RoomStatus = 'Available'
): { success: boolean; error?: string; booking?: Booking } => {
  const bookings = getBookings();
  const bookingIndex = bookings.findIndex((b) => b.id === bookingId);
  if (bookingIndex === -1) {
    return { success: false, error: 'Booking record not found.' };
  }

  const booking = bookings[bookingIndex];
  if (booking.status !== 'CheckedIn') {
    return { success: false, error: 'This booking is already checked out or cancelled.' };
  }

  // Update booking record
  bookings[bookingIndex].status = 'CheckedOut';
  bookings[bookingIndex].paymentStatus = 'Paid'; // Forced to paid in full upon checkout for simplified flow
  bookings[bookingIndex].actualCheckOutDate = getFormattedDateTime();
  saveBookings(bookings);

  // Update Room status back to available
  const rooms = getRooms();
  const roomIndex = rooms.findIndex((r) => r.id === booking.roomId);
  if (roomIndex !== -1) {
    rooms[roomIndex].status = nextRoomStatus;
    saveRooms(rooms);
  }

  addAuditLog(
    receptionistId,
    receptionistName,
    'Receptionist',
    booking.branch,
    `Check-out Guest: ${booking.guestName}`,
    `Room: ${booking.roomNumber} checkout completed. Final invoice GH₵${booking.totalPrice.toFixed(2)} paid in full. Room marked as ${nextRoomStatus}.`
  );

  return { success: true, booking: bookings[bookingIndex] };
};

export const cancelBooking = (
  receptionistId: string,
  receptionistName: string,
  bookingId: string
): { success: boolean; error?: string; booking?: Booking } => {
  const bookings = getBookings();
  const bookingIndex = bookings.findIndex((b) => b.id === bookingId);
  if (bookingIndex === -1) {
    return { success: false, error: 'Booking record not found.' };
  }

  const booking = bookings[bookingIndex];
  if (booking.status !== 'CheckedIn') {
    return { success: false, error: 'Only active Checked-In bookings can be cancelled.' };
  }

  // Update booking record
  bookings[bookingIndex].status = 'Cancelled';
  saveBookings(bookings);

  // Update Room status back to available
  const rooms = getRooms();
  const roomIndex = rooms.findIndex((r) => r.id === booking.roomId);
  if (roomIndex !== -1) {
    rooms[roomIndex].status = 'Available';
    saveRooms(rooms);
  }

  addAuditLog(
    receptionistId,
    receptionistName,
    'Receptionist',
    booking.branch,
    `Cancel Booking: ${booking.guestName}`,
    `Room: ${booking.roomNumber} booking cancelled.`
  );

  return { success: true, booking: bookings[bookingIndex] };
};

export const updateBookingPayment = (
  receptionistId: string,
  receptionistName: string,
  bookingId: string,
  paymentStatus: PaymentStatus
): { success: boolean; error?: string; booking?: Booking } => {
  const bookings = getBookings();
  const index = bookings.findIndex((b) => b.id === bookingId);
  if (index === -1) {
    return { success: false, error: 'Booking not found.' };
  }

  const booking = bookings[index];
  bookings[index].paymentStatus = paymentStatus;
  saveBookings(bookings);

  addAuditLog(
    receptionistId,
    receptionistName,
    'Receptionist',
    booking.branch,
    'Update Payment Status',
    `Guest ${booking.guestName} (Room ${booking.roomNumber}) payment updated to: ${paymentStatus}`
  );

  return { success: true, booking: bookings[index] };
};

export const updateRoomStatus = (
  userId: string,
  userName: string,
  userRole: Role,
  roomId: string,
  status: RoomStatus
): { success: boolean; error?: string } => {
  const rooms = getRooms();
  const index = rooms.findIndex((r) => r.id === roomId);
  if (index === -1) {
    return { success: false, error: 'Room not found.' };
  }

  const room = rooms[index];
  if (room.status === 'Occupied' && status !== 'Occupied') {
    return { success: false, error: 'Cannot change status of occupied room. Please complete guest check-out first.' };
  }

  const oldStatus = room.status;
  room.status = status;
  saveRooms(rooms);

  addAuditLog(
    userId,
    userName,
    userRole,
    room.branch,
    'Update Room Status',
    `Room ${room.roomNumber} status changed from ${oldStatus} to ${status}.`
  );

  return { success: true };
};

