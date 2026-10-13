export type PlaceLocation = {
  latitude: number;
  longitude: number;
  address?: string;
  countryCode?: string;
};

export type WorkingHours = {
  open?: string;
  close?: string;
};

export type Place = {
  id: string;
  name?: string;
  addedManually?: boolean;
  needsPhotoVerification?: boolean;
  photos: string[];
  menuPhotos?: string[];
  location: PlaceLocation;
  keywords: string[];
  categories: string[];
  phoneNumber?: string;
  phoneNumbers?: string[];
  workingHours?: WorkingHours;
  personalRating?: number;
  ratingQuality?: number;
  ratingPrice?: number;
  personalNote?: string;
  publicNote?: string;
  searchTerms?: string[];
  searchText?: string;
  createdAt: string;
  updatedAt: string;
};

export type PlaceDraft = Omit<Place, "id" | "createdAt" | "updatedAt"> & {
  id?: string;
};
