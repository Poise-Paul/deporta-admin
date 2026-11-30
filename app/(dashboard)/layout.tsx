"use client"

import type React from "react"

import { useEffect } from "react"
import { usePathname, useRouter } from "next/navigation"
import { useAppSelector } from "@/lib/store/hooks"
import { endSession, isEndingSession, isTokenExpired } from "@/lib/session"
import { AdminSidebar } from "@/components/layout/admin-sidebar"
import { AdminHeader } from "@/components/layout/admin-header"
import { useTripEvents } from "@/hooks/use-trip-events"

// Socket listeners that must run on every dashboard page. Rendered only once
// the admin is signed in, so the socket connects with their token.
function DashboardSocketListeners() {
  useTripEvents()
  return null
}

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const router = useRouter()
  const pathname = usePathname()
  const { isAuthenticated, token } = useAppSelector((state) => state.auth)
  // A saved login whose token has already expired: sign out before any page
  // fires requests that the server will reject.
  const expired = isAuthenticated && isTokenExpired(token)

  useEffect(() => {
    if (expired) {
      endSession("expired")
    } else if (!isAuthenticated && !isEndingSession()) {
      // Come back to this page after signing in.
      router.replace(`/login?next=${encodeURIComponent(pathname)}`)
    }
  }, [isAuthenticated, expired, pathname, router])

  if (!isAuthenticated || expired) {
    return null
  }

  return (
    <div className="min-h-screen flex bg-muted/30">
      <DashboardSocketListeners />
      <AdminSidebar />
      <div className="flex-1 flex flex-col min-h-screen">
        <AdminHeader />
        <main className="flex-1 p-6 overflow-auto">{children}</main>
      </div>
    </div>
  )
}
