---
layout: pvo
title: My saved
permalink: /saved/
search_exclude: true
show_reading_time: false
active_tab: saved
description: The events, photos and videos, resources, and jobs you saved, in one list that follows your PVO account.
pvo_script: /assets/js/pvo/saved.js
---
{%- comment -%} OCS card panels, OCS buttons (filters use primary/secondary for pressed/not), OCS status box; Tailwind arrangement. Logic: assets/js/pvo/saved.js {%- endcomment -%}
<p class="max-w-3xl mb-6">Everything you saved with the <strong>Save</strong> button on events, photos and videos, resources, and jobs. Your list is kept with your PVO account, so it is here whenever you log in.</p>

<p data-saved-loading>Loading your saved items…</p>

<div hidden data-saved-gate="signed-out">
  <div class="p-4 rounded-lg bg-neutral-800 border border-neutral-700 max-w-3xl">
    <h2 class="text-xl font-bold m-0">Log in to see your saved items</h2>
    <p class="my-3">Saving needs a free PVO account. Once you are logged in, press <strong>Save</strong> on any event, resource, job, or photo and it will be listed here.</p>
    <div class="flex flex-wrap gap-2">
      <a class="medium filledTinted primary inline-flex items-center" href="{{ '/member-login/' | relative_url }}?next={{ '/saved/' | relative_url | url_encode }}">Member Login</a>
      <a class="medium primary inline-flex items-center" href="{{ '/member-login/' | relative_url }}?next={{ '/saved/' | relative_url | url_encode }}#create">Create an account</a>
    </div>
  </div>
</div>

<div hidden data-saved-gate="guest">
  <div class="p-4 rounded-lg bg-neutral-800 border border-neutral-700 max-w-3xl">
    <h2 class="text-xl font-bold m-0">Create an account to save items</h2>
    <p class="my-3">You are using a temporary guest session, which cannot keep a saved list. End the guest session, then create a free account. It only takes a minute.</p>
    <button type="button" class="medium primary" data-pvo-signout data-signout-next="{{ '/member-login/' | relative_url }}?next={{ '/saved/' | relative_url | url_encode }}#create">End guest session and create an account</button>
  </div>
</div>

<div hidden data-saved-gate="error">
  <p class="overall-status partial max-w-3xl" data-saved-error>Your saved items could not be loaded right now. Please try again in a moment.</p>
</div>

<div hidden data-saved>
  <div class="flex flex-wrap gap-2" role="group" aria-label="Show one kind of saved item" data-saved-filters>
    <button class="small primary inline-flex items-center gap-2" type="button" aria-pressed="true" data-saved-filter="">All <span data-saved-count=""></span></button>
    {%- assign kinds = "event|Events,photo|Photos & videos,resource|Resources,job|Jobs" | split: "," %}
    {%- for kind in kinds %}
    {%- assign k = kind | split: "|" %}
    <button class="small secondary inline-flex items-center gap-2" type="button" aria-pressed="false" data-saved-filter="{{ k[0] }}">{{ k[1] }} <span data-saved-count="{{ k[0] }}"></span></button>
    {%- endfor %}
  </div>
  <p class="text-sm text-neutral-400 mt-3 mb-4" aria-live="polite" data-saved-summary></p>

  <ul class="grid gap-3 xl:grid-cols-2 p-0 m-0 list-none" data-saved-list></ul>

  <div hidden data-saved-empty>
    <div class="p-4 sm:p-6 rounded-lg bg-neutral-800 border border-neutral-700 max-w-3xl">
      <h2 class="text-xl font-bold m-0" data-saved-empty-title>Nothing saved yet</h2>
      <p class="my-3" data-saved-empty-text>Press <strong>Save</strong> on anything you want to come back to. It will be listed here.</p>
      <div class="flex flex-wrap gap-2">
        <a class="medium filledTinted primary inline-flex items-center" href="{{ '/' | relative_url }}#calendar">Browse events</a>
        <a class="medium primary inline-flex items-center" href="{{ '/resources/' | relative_url }}">Resource Hub</a>
        <a class="medium primary inline-flex items-center" href="{{ '/jobs/' | relative_url }}">Employment Board</a>
        <a class="medium primary inline-flex items-center" href="{{ '/gallery/' | relative_url }}">Photos &amp; videos</a>
      </div>
    </div>
  </div>
</div>
