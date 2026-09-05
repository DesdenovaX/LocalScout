import { create } from "zustand";

type AppFeedbackState = {
  message: string;
  showMessage: (message: string) => void;
  clearMessage: () => void;
};

export const useAppFeedbackStore = create<AppFeedbackState>((set) => ({
  message: "",
  showMessage: (message) => set({ message }),
  clearMessage: () => set({ message: "" }),
}));
