CREATE TABLE "PlannerPreference" (
  "userId" TEXT NOT NULL PRIMARY KEY,
  "interests" TEXT[] NOT NULL,
  "vibes" TEXT[] NOT NULL,
  CONSTRAINT "PlannerPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
