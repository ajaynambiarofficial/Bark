import { createContext, useContext, useEffect, useState, type PropsWithChildren } from "react";
import { dataSources } from "../../config/data-sources";

export type BookingAgentType = "inhouse" | "outsource";
export type BookingFilter = "all" | BookingAgentType;
export type BookingAgentTypes = Record<string, BookingAgentType>;

interface BookingAgentFilterValue {
  bookingFilter: BookingFilter;
  setBookingFilter(filter: BookingFilter): void;
  bookingAgentTypes: BookingAgentTypes | null;
}

const BookingAgentFilterContext = createContext<BookingAgentFilterValue | null>(null);

export function normalizeAgentKey(value: string) {
  return value.toLocaleLowerCase().replace(/[^a-z0-9]/g, "");
}

export function BookingAgentFilterProvider({ children }: PropsWithChildren) {
  const [bookingFilter, setBookingFilter] = useState<BookingFilter>("all");
  const [bookingAgentTypes, setBookingAgentTypes] = useState<BookingAgentTypes | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void fetch(dataSources.internalApi.bookingAgentTypes, { credentials: "include", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Could not load agent types.");
        return response.json() as Promise<{ data: { key: string; type: BookingAgentType }[] }>;
      })
      .then((result) => setBookingAgentTypes(Object.fromEntries(result.data.map(({ key, type }) => [key, type]))))
      .catch(() => { if (!controller.signal.aborted) setBookingAgentTypes(null); });
    return () => controller.abort();
  }, []);

  return <BookingAgentFilterContext.Provider value={{ bookingFilter, setBookingFilter, bookingAgentTypes }}>{children}</BookingAgentFilterContext.Provider>;
}

export function useBookingAgentFilter() {
  const value = useContext(BookingAgentFilterContext);
  if (!value) throw new Error("useBookingAgentFilter must be used within BookingAgentFilterProvider.");
  return value;
}
