/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type Branch = 'Annex' | 'Ayigya';
export type Role = 'Manager' | 'Receptionist';
export type RoomStatus = 'Available' | 'Occupied' | 'Maintenance' | 'Cleaning' | 'occupied_hold' | 'vacant';
export type BookingStatus = 'Confirmed' | 'CheckedIn' | 'CheckedOut' | 'Cancelled' | 'No Show' | 'locked' | 'checking_in' | 'paid' | 'checked_out';
export type PaymentStatus = 'Paid' | 'Unpaid' | 'Partial' | 'Partially Paid (50% Deposit)';

export interface User {
  id: string;
  email: string;
  password?: string; // Opt out in some outputs, but needed for mock database
  name: string;
  role: Role;
  branch?: Branch; // Undefined for Manager, specified for Receptionist
  assignedBranch?: Branch;
  createdAt: string;
  ip?: string;
}

export interface Room {
  id: string;
  roomNumber: string;
  roomType: string; // e.g. Single, Double, Deluxe, Suite, Executive
  price: number;
  status: RoomStatus;
  branch: Branch;
  amenities: string[];
  description?: string;
  maxGuests?: number;
  normalBookingPrice?: number;
  normalBookingMaxGuests?: number;
  occasionBookingPrice?: number;
  occasionBookingMaxGuests?: number;
}

export interface Booking {
  id: string;
  roomId: string;
  roomNumber: string;
  branch: Branch;
  guestName: string;
  guestContact: string;
  checkInDate: string;
  checkOutDate: string;
  status: BookingStatus;
  totalPrice: number;
  paymentStatus: PaymentStatus;
  receptionistId: string;
  receptionistName: string;
  createdAt: string;
  actualCheckOutDate?: string;
  amountPaid?: number;
  deposit?: number;
  amountReceived?: number;
  guestEmail?: string;
  isOccasion?: boolean;
  guestCount?: number;
  lateCheckOutFeeApplied?: number;
  payRemainingOnCheckIn?: boolean;
  dateCreated?: any;
  totalRate?: number;
  isOccasionBooking?: boolean;
  roomType?: string;
  lodgeBranch?: string;
  occasionMaxGuests?: number;
  occasionPrice?: number;
  normalMaxGuests?: number;
  normalPrice?: number;
}

export interface AuditLog {
  id: string;
  timestamp: string;
  userId: string;
  userName: string;
  userRole: Role;
  branch: Branch | 'Global';
  action: string;
  details?: string;
}
