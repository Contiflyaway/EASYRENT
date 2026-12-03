StationFirst London

A station-first rental search prototype for the UCL Entrepreneurs hackathon. Choose a London station, compare rental costs and requirements, and draft an enquiry to a letting agent about upcoming properties.

## Why contact local agents directly?

Online listings can lag behind what letting agents have available or expect to list soon. Once renters know their preferred station, budget, move-in date, tenancy length, and must-haves, they can send a clear brief to agents who cover that area. Agents can then recommend homes that fit, including upcoming properties that may not yet be advertised. This can save renters time they would otherwise spend checking multiple sites and going through listings one by one.

StationFirst automatically drafts an editable email to a local letting agent using the selected filters. The draft includes the preferred station, search radius, budget, property preferences, move-in date, tenancy length, and must-haves, and asks the agent to recommend suitable homes. Renters can review and personalise the draft before sending it.

## Run the demo

Open `london_station_first_rental_finder_tenancy.html` in Chrome, Edge, or another modern browser. The project is a single HTML file with no build step or backend. An internet connection is needed for the map, styles, and optional public data requests.

To host it with GitHub Pages, upload the HTML file to your repository as `index.html`. In **Settings → Pages**, choose **Deploy from a branch**, then select **main** and **/(root)**. GitHub displays the website URL once it is published.

## How to use it

1. **Pick a station.** Search the built-in London Zone 1–6 directory, or select a station on the map. Set a straight-line search radius from 0.25 to 30 miles.
2. **Set your rental criteria.** Choose a monthly budget, number of bedrooms, furnishing, property type, and whether utilities are included. Set your preferred move-in date and tenancy length in months. Leave either field blank if you are flexible. You can also flag requirements such as a bedroom window, pet permission, step-free access, or flexibility on a UK guarantor.
3. **Compare the sample listings.** Review estimated monthly costs and conditions that still need confirmation. A listing with no stated availability or lease length stays visible as **Tenancy to confirm** when those criteria are selected.
4. **Browse live adverts or draft an enquiry.** Use the Rightmove, Zoopla, and SpareRoom links under the map. Use **Off-Market Outreach** to draft an English message about upcoming properties. The draft includes your selected move-in date and tenancy length. Verify the recipient's contact details before sending.

## Data and coverage

- **Sample data:** The in-app listings, costs, and agent profiles demonstrate the workflow. They do not represent verified properties or verified contact details.
- **Live listings:** The portal buttons open external websites. The prototype does not retrieve, combine, or apply its filters to listings on those websites.
- **Transport and area data:** The app includes a built-in station directory and can request additional TfL stop results and police.uk data when those services are available. The built-in directory is a selection of stops.
- **Map:** Leaflet displays an OpenFreeMap basemap through MapLibre GL. The basemap uses OpenStreetMap data.
