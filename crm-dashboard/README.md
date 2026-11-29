# Tendr — Support CRM dashboard

A support-desk CRM dashboard built with React, Vite and GSAP. It has three views:

- **Cases**: a kanban pipeline (New → Working → Waiting on client → Resolved), a top-drivers donut that switches between 30 and 90 days, and case-health gauges.
- **Journeys**: the step-by-step flow for one case, grouped as Intake, Diagnosis, Resolution and Follow-up. Drag a crew member onto a step to assign it, or mark steps done. Also shows suggested knowledge articles and a steps-by-state bubble chart.
- **Insights**: KPI tiles, an opened-vs-resolved line chart (14 or 30 days, hover for values), per-person workload and cases by team.

## Motion
- The page heading slides in, then panels rise in a stagger (`expo.out`).
- Kanban cards enter row by row and the dashed connectors between them grow in. The `···` button moves a card to the next column with a GSAP Flip.
- Pill toggles: the dark highlight glides between options with a slight squash.
- Numbers count up. The donut, gauges and bars sweep in. The line chart draws itself and morphs when you switch range.
- Journey connectors draw in, and the paths into active steps keep a marching dash. Assigned avatars pop in. Marking a step done fires a small burst, and the bubbles grow with an elastic ease.
- Light and dark themes (toggle in the left rail), a search overlay (`Search` button) and toasts.
- Animations are reduced when the visitor's system asks for reduced motion.

## Run
```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # static output in dist/
```
All names and data are fictional.
