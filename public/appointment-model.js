(function (globalScope) {
  function createAppointmentModel(config) {
    const slotDurationMinutes = config.slotDurationMinutes || 30;

    function parseTimeToMinutes(time) {
      const [hours, minutes] = time.split(":").map(Number);
      return hours * 60 + minutes;
    }

    function formatMinutes(totalMinutes) {
      const hours = Math.floor(totalMinutes / 60);
      const minutes = totalMinutes % 60;
      return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
    }

    function startOfDay(date) {
      const value = new Date(date);
      value.setHours(0, 0, 0, 0);
      return value;
    }

    function toDateKey(date) {
      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, "0");
      const day = String(date.getDate()).padStart(2, "0");
      return `${year}-${month}-${day}`;
    }

    function createSlotDate(baseDate, minutes) {
      const slotDate = new Date(baseDate);
      slotDate.setHours(0, 0, 0, 0);
      slotDate.setMinutes(minutes);
      return slotDate;
    }

    function rangesOverlap(startA, endA, startB, endB) {
      return startA < endB && startB < endA;
    }

    function isVacationDay(date, vacations) {
      return vacations.some((vacation) => {
        const day = startOfDay(date).getTime();
        const start = startOfDay(new Date(vacation.startDate)).getTime();
        const end = startOfDay(new Date(vacation.endDate)).getTime();
        return day >= start && day <= end;
      });
    }

    function isSlotBlocked(slotStart, slotEnd, blockers) {
      return blockers.some((blocker) => {
        const blockerStart = new Date(blocker.start);
        const blockerEnd = new Date(blocker.end);
        return rangesOverlap(slotStart.getTime(), slotEnd.getTime(), blockerStart.getTime(), blockerEnd.getTime());
      });
    }

    function isSlotBooked(slotStart, slotEnd, appointments) {
      return appointments.some((appointment) => {
        if (appointment.status === "cancelled") {
          return false;
        }

        const appointmentStart = new Date(appointment.start);
        const appointmentEnd = new Date(appointment.end);
        return rangesOverlap(slotStart.getTime(), slotEnd.getTime(), appointmentStart.getTime(), appointmentEnd.getTime());
      });
    }

    function createDay(date, now, data) {
      const dayIndex = date.getDay();
      const hours = config.openingHours[dayIndex];
      const dayKey = toDateKey(date);
      const dayLabel = new Intl.DateTimeFormat("de-DE", {
        weekday: "long",
        day: "2-digit",
        month: "2-digit"
      }).format(date);

      if (!hours || isVacationDay(date, data.vacations)) {
        return {
          dateKey: dayKey,
          dateLabel: dayLabel,
          isClosed: true,
          slots: []
        };
      }

      const startMinutes = parseTimeToMinutes(hours.start);
      const endMinutes = parseTimeToMinutes(hours.end);
      const slots = [];

      for (let current = startMinutes; current + slotDurationMinutes <= endMinutes; current += slotDurationMinutes) {
        const slotStart = createSlotDate(date, current);
        const slotEnd = createSlotDate(date, current + slotDurationMinutes);

        if (slotStart.getTime() <= now.getTime()) {
          continue;
        }

        if (isSlotBlocked(slotStart, slotEnd, data.blockers)) {
          continue;
        }

        if (isSlotBooked(slotStart, slotEnd, data.appointments)) {
          continue;
        }

        slots.push({
          id: `${dayKey}-${formatMinutes(current)}`,
          start: slotStart.toISOString(),
          end: slotEnd.toISOString(),
          dateKey: dayKey,
          dateLabel: dayLabel,
          startLabel: formatMinutes(current),
          endLabel: formatMinutes(current + slotDurationMinutes),
          timeLabel: `${formatMinutes(current)} - ${formatMinutes(current + slotDurationMinutes)}`
        });
      }

      return {
        dateKey: dayKey,
        dateLabel: dayLabel,
        isClosed: false,
        slots
      };
    }

    function getAvailabilityWindow(options = {}) {
      const now = options.now ? new Date(options.now) : new Date();
      const days = options.days || config.bookingWindowDays || 14;
      const data = {
        appointments: options.appointments || [],
        blockers: options.blockers || [],
        vacations: options.vacations || []
      };
      const calendarDays = [];

      for (let offset = 0; offset < days; offset += 1) {
        const date = startOfDay(now);
        date.setDate(date.getDate() + offset);
        calendarDays.push(createDay(date, now, data));
      }

      return {
        days: calendarDays,
        freeSlots: calendarDays.flatMap((day) => day.slots)
      };
    }

    return {
      getAvailabilityWindow
    };
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { createAppointmentModel };
  }

  globalScope.createAppointmentModel = createAppointmentModel;
})(typeof globalThis !== "undefined" ? globalThis : window);
