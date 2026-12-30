<script setup lang="ts">
// 07-pages.md: Profile page = single layout with ProfileCard, FriendsCard (+ AgentMemoriesCard when the agent is on).
const { agentEnabled, profile, onOpenTarget } = usePlanner()
onOpenTarget('profile', () => {}) // opening the page is all there is to do
</script>

<template>
  <div class="mx-auto max-w-lg space-y-4">
    <!-- First: "Add a friend first" in a note leads here. -->
    <FriendsCard v-if="profile" />
    <ProfileCard />
    <AgentMemoriesCard v-if="agentEnabled && profile" />
  </div>
</template>
