<template>
  <header class="layout-header mb-2">
    <nav class="navbar">
      <div class="header-left">
        <!-- 手機版選單按鈕 -->
        <Button
          icon="pi pi-bars" variant="text" rounded severity="secondary" class="mobile-only mr-2"
          @click="mobileMenuVisible = true" />

        <div class="flex flex-col gap-1">
          <div class="title-wrapper">
            <div class="website-title">{{ authStore.websiteProperties.title }}</div>
          </div>
          <!-- 手機版學生姓名 -->
          <div
            v-if="authStore.user?.name"
            class="student-name-mobile mobile-only px-2 py-0.5 rounded text-sm font-bold border border-orange-100">
            {{ authStore.user.name.slice(-2) }} 您好
          </div>
          <div class="breadcrumb desktop-only">
            <template v-for="(item, index) in breadcrumbItems" :key="index">
              <span
                class="breadcrumb-item" :class="{
                  active: Number(index) === breadcrumbItems.length - 1,
                  'cursor-pointer hover:text-gray-900': item.to
                }" @click="item.to && router.push(item.to)">
                <span class="ml-1">{{ item.label }}</span>
              </span>
              <span v-if="Number(index) < breadcrumbItems.length - 1" class="breadcrumb-separator">
                <i class="pi pi-angle-right" style="font-size: 0.75rem;"/>
              </span>
            </template>
            <!-- 桌面版學生姓名 -->
            <div
              v-if="authStore.user?.name"
              class="student-name-desktop ml-3 px-2 py-0.5 rounded text-xs font-bold border border-orange-100">
              {{ authStore.user.name.slice(-2) }} 您好
            </div>
          </div>
        </div>
      </div>

      <!-- 手機版右側快捷按鈕 -->
      <div class="mobile-right-actions mobile-only">
        <div class="speed-test-container">
          <SpeedTest />
        </div>
        <Button variant="text" rounded severity="secondary" aria-label="推播通知" @click="router.push('/notifications')">
          <i class="pi pi-bell"/>
          <!-- 通知紅點 -->
          <span v-if="hasUnreadNotification" class="absolute right-1 top-1/2 flex h-2 w-2">
            <span class="absolute inline-flex h-full w-full animate-ping rounded-full bg-orange-400 opacity-75"/>
            <span class="relative inline-flex h-2 w-2 rounded-full bg-orange-500"/>
          </span>
        </Button>
        <Button variant="text" rounded severity="secondary" aria-label="學員公告" @click="router.push('/announcements')">
          <i class="pi pi-megaphone"/>
          <!-- 公告紅點 -->
          <span v-if="hasAnyUnreadAnnouncement" class="absolute right-1 top-1/2 flex h-2 w-2">
            <span class="inline-flex h-2 w-2 rounded-full bg-orange-500"/>
          </span>
        </Button>
      </div>
      <div class="right-section desktop-only">
        <div class="speed-test-container">
          <SpeedTest />
        </div>
        <Button variant="text" severity="secondary" aria-label="Notifications" @click="router.push('/notifications')">
          <i class="pi pi-bell"/>
          <span v-if="hasUnreadNotification" class="absolute right-1 top-1/2 flex h-2 w-2">
            <span class="absolute inline-flex h-full w-full animate-ping rounded-full bg-orange-400 opacity-75"/>
            <span class="relative inline-flex h-2 w-2 rounded-full bg-orange-500"/>
          </span>
        </Button>
        <Button variant="text" rounded severity="secondary" aria-label="學員公告" @click="router.push('/announcements')">
          <i class="pi pi-megaphone"/>
          <!-- 公告紅點 -->
          <span v-if="hasAnyUnreadAnnouncement" class="absolute right-1 top-1/2 flex h-2 w-2">
            <span class="inline-flex h-2 w-2 rounded-full bg-orange-500"/>
          </span>
        </Button>
        <Button
          text severity="secondary" class="flex gap-2 student-area-btn" aria-haspopup="true"
          aria-controls="student_menu" @click="toggleStudentMenu">
          <span class="student-area-label">學員專區</span>
          <i class="pi pi-angle-down"/>
          <Avatar icon="pi pi-user" shape="circle" class="student-area-avatar" />
        </Button>
        <Menu id="student_menu" ref="studentMenu" :model="studentItems" :popup="true">
          <template #item="{ item, props }">
            <a v-ripple class="flex items-center" v-bind="props.action">
              <span :class="item.icon" />
              <span class="ml-2">{{ item.label }}</span>
              <Badge v-if="item.badge" class="ml-auto bg-orange-500" :value="item.badge" />
            </a>
          </template>
          <template #end>
            <Button
              text severity="danger" class="w-full flex gap-3 px-4 py-3 justify-start items-center"
              @click="handleLogout">
              <i class="pi pi-sign-out"/>
              <span class="font-medium">登出</span>
            </Button>
          </template>
        </Menu>
      </div>
    </nav>

    <!-- 手機版選單 -->
    <Drawer v-model:visible="mobileMenuVisible" header="功能選單" class="layout-mobile-drawer">
      <div class="flex flex-col h-full">
        <div class="flex-1">
          <div class="px-4 py-2 text-sm text-gray-500 font-medium uppercase tracking-wider">導覽</div>
          <div class="mb-4">
            <div
              v-for="(item, index) in breadcrumbItems" :key="index" class="px-6 py-2"
              :class="{ 'text-orange-500 font-bold': Number(index) === breadcrumbItems.length - 1, 'text-gray-600': Number(index) !== breadcrumbItems.length - 1 }">
              <div class="flex items-center gap-2 cursor-pointer" @click="item.to && router.push(item.to)">
                <i v-if="Number(index) > 0" class="pi pi-angle-right text-xs text-gray-400"/>
                <span>{{ item.label }}</span>
              </div>
            </div>
          </div>

          <Divider />

          <div class="px-4 py-2 text-xs text-gray-400 font-bold uppercase tracking-widest">學員專區</div>
          <Menu :model="studentItems" class="w-full border-none shadow-none">
            <template #item="{ item, props }">
              <a v-ripple class="flex items-center" v-bind="props.action">
                <span :class="item.icon" />
                <span>{{ item.label }}</span>
                <Badge v-if="item.badge" class="ml-auto bg-orange-500" :value="item.badge" />
              </a>
            </template>
          </Menu>

        </div>
        <div class="p-4 border-t mt-auto">
          <Button label="登出系統" icon="pi pi-sign-out" severity="danger" class="w-full" @click="handleLogout" />
        </div>
      </div>
    </Drawer>
  </header>
</template>

<script setup lang="ts">
import { useAuthStore } from '~/stores/auth'
import { useNotificationCache, type ApiNotificationItem } from '~/composables/useNotificationCache'
import { useAnnouncementCache } from '~/composables/useAnnouncementCache'
import SpeedTest from './SpeedTest.vue'

const authStore = useAuthStore()
const { hasUnread: hasUnreadNotification, notifications: notificationList, readStatusMap: notificationReadMap, backgroundInit: notificationBackgroundInit } = useNotificationCache()
const { hasAnyUnread: hasAnyUnreadAnnouncement, backgroundInit: announcementBackgroundInit } = useAnnouncementCache()

const router = useRouter()
const route = useRoute()

const isCoursePage = computed(() => {
  return route.path.startsWith('/courses/')
})

const breadcrumbItems = computed(() => {
  const items: { label: string; to?: string }[] = [
    {
      label: '首頁',
      to: '/myCourses'
    }
  ]

  if (route.path.startsWith('/notifications')) {
    items.push({
      label: '推播通知',
      to: '/notifications'
    })
  } else if (route.path.startsWith('/announcements')) {
    items.push({
      label: '學員公告',
      to: '/announcements'
    })
  } else {
    items.push({
      label: '我的課程',
      to: '/myCourses'
    })

    if (isCoursePage.value) {
      items.push({
        label: '看課系統'
      })
    }
    if (route.path.startsWith('/student-area')) {
      items.push({
        label: '學員專區',
        to: '/student-area'
      })
    }
  }

  return items
})

const studentMenu = ref()
const mobileMenuVisible = ref(false)

/** 推播未讀筆數 */
const unreadNotificationCount = computed(() => {
  return notificationList.value.filter((n: ApiNotificationItem) => !notificationReadMap.value[n.id]).length
})

const studentItems = computed(() => [
  {
    label: '我的課程',
    icon: 'pi pi-book',
    command: () => router.push('/myCourses')
  },
  {
    label: '學員公告',
    icon: 'pi pi-megaphone',
    badge: hasAnyUnreadAnnouncement.value ? '新' : undefined,
    command: () => router.push('/announcements')
  },
  {
    label: '推播通知',
    icon: 'pi pi-bell',
    badge: unreadNotificationCount.value > 0 ? String(unreadNotificationCount.value) : undefined,
    command: () => router.push('/notifications')
  },
  {
    label: '學習診斷',
    icon: 'pi pi-chart-bar',
    command: () => router.push('/student-area?tab=diagnosis')
  },
  {
    label: '觀看紀錄',
    icon: 'pi pi-history',
    command: () => router.push('/student-area?tab=watch-history')
  },
  {
    label: '收藏課程',
    icon: 'pi pi-bookmark',
    command: () => router.push('/student-area?tab=saved-courses')
  },
  {
    label: 'AI 助教',
    icon: 'pi pi-comments',
    command: () => router.push('/student-area?tab=ai-history')
  },
  {
    label: '隨堂測驗',
    icon: 'pi pi-check-square',
    command: () => router.push('/student-area?tab=quiz-history')
  },
  {
    label: '我的筆記',
    icon: 'pi pi-pencil',
    command: () => router.push('/student-area?tab=my-notes')
  },
  {
    label: '回報查詢',
    icon: 'pi pi-exclamation-circle',
    command: () => router.push('/student-area?tab=feedback-history')
  },
  {
    label: '問題反應',
    icon: 'pi pi-envelope',
    command: () => router.push('/student-area?tab=opinions')
  }
])

// 監聽路由變化，一旦路由改變就關閉選單
watch(() => route.fullPath, () => {
  mobileMenuVisible.value = false
})

const toggleStudentMenu = (event: any) => {
  studentMenu.value.toggle(event)
}

const handleLogout = () => {
  authStore.logoutWithRedirect()
}

// 背景初始化推播通知與公告快取（取得列表以判斷未讀紅點）
onMounted(() => {
  notificationBackgroundInit()
  announcementBackgroundInit()
})
</script>

<style scoped lang="scss">
.layout-header {
  background-color: #ffffff;
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.05);
  z-index: 100;
}

.navbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 1rem 2rem;
  max-width: 1400px;
  margin: 0 auto;

  @media (max-width: 1024px) {
    padding: 1rem;
  }

  .header-left {
    display: flex;
    align-items: center;
    gap: 0.5rem;

    .title-wrapper {
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }
  }

  .website-title {
    font-size: 1.75rem;
    font-weight: bold;
    color: #333;
    line-height: 1.2;

    @media (max-width: 640px) {
      font-size: 1.25rem;
    }
  }

  .right-section {
    align-items: center;
    gap: 1rem;
    cursor: pointer;
  }

  .student-area-avatar {
    background-color: #f97316;
    color: #ffffff;
    font-weight: 600;
  }

  .mobile-right-actions {
    display: flex;
    align-items: center;
    gap: 0.25rem;
  }

  .speed-test-container {
    margin-left: auto;
    margin-right: 0.5rem;

    @media (min-width: 1024px) {
      margin-left: 0;
      margin-right: 1rem;
    }
  }
}

.desktop-only {
  display: none !important;
}

.mobile-only {
  display: flex !important;
  align-items: center;
}

@media (min-width: 1024px) {
  .desktop-only {
    display: flex !important;
    align-items: center;
  }

  .mobile-only {
    display: none !important;
  }
}

.breadcrumb {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.875rem;
  color: #6b7280;

  .breadcrumb-item {
    display: flex;
    align-items: center;
    cursor: pointer;
    text-decoration: none;
    color: inherit;
    transition: color 0.2s;

    &:hover {
      color: #374151;
    }

    &.active {
      color: #f97316;
      font-weight: 500;
      cursor: default;
    }
  }

  .breadcrumb-separator {
    display: flex;
    align-items: center;
    color: #9ca3af;
  }
}

:deep(.layout-mobile-drawer) {
  .p-drawer-content {
    padding: 0;
  }

  .p-menu {
    border: none;
    background: transparent;
  }
}
</style>
