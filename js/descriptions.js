// ============================================================================
// DESCRIPTIONS
//
// The "How to use this map" guide at the top of the sidebar, the text shown
// when someone clicks an "i" button, and the numbered source list at the
// bottom of the sidebar.
//
// Each description is a list of { heading, text } paragraphs. <sup>1</sup>
// refers to the first entry of SOURCES, and so on.
// ============================================================================

// "How to use this map". Each part has a title and a list of points.
export const GUIDE = [
    {
        title: "Getting around",
        items: [
            { heading: "Choose a region", text: "The map zooms to it, and the four figures below the buttons change to that region." },
            { heading: "Pick a map", text: "Each button under “What do you want to see?” shows a ready-made map. “Vulnerability + transit” is the one you start on." },
            { heading: "Click for details", text: "Click a census tract, route, rail station or place to open its details. On the Transit map, click any empty spot to see the ride-by-phone services that pick up there. Pointing with the mouse only highlights; it does not open anything." },
            { heading: "Single out a route", text: "Point at a bus or rail line and the other routes fade." },
            { heading: "Use the legend", text: "Point at an item in the legend, at the bottom right of the map, to find it on the map. Point at one rail letter to see that line and its stations. Click “Legend” to fold it away." },
            { heading: "Zoom in for more", text: "Smaller bus routes, stops, station names, route numbers and public schools appear as you zoom in." },
            { heading: "Find an address", text: "Type it in the search box to jump there." },
            { heading: "Make your own map", text: "Change the background under “Background map”, or switch single layers on and off under “Choose individual layers”. The ⓘ buttons there explain each source and its limits." },
            { heading: "On a phone", text: "The ☰ Layers button at the top left opens and closes this panel." }
        ]
    },
    {
        title: "Reading the map",
        items: [
            { heading: "Census tract colors", text: "Social vulnerability, from yellow (low) to red (high). A score of 0.80 means a tract is more vulnerable than 80% of Colorado tracts. Dark red marks the five highest, and gray tracts have too few residents for a score." },
            { heading: "Bus lines", text: "Thicker lines run more often: frequent routes about every 15 minutes, regular routes every 20 to 60 minutes, limited routes a few times a day." },
            { heading: "Lettered circles", text: "RTD train lines, each in its own color: commuter rail (A to the airport, B, G and N) and light rail (C, D, E, R, T and W). The letter sits at the far end of its line. Where lines share a track, they are drawn side by side." },
            { heading: "Dashed outlines", text: "Areas where you can book a ride by phone. This is most of the transit in the rural regions." },
            { heading: "Transit gaps", text: "That map colors only high-vulnerability tracts, by the best scheduled transit within a quarter mile of them." },
            { heading: "Faded areas", text: "Everything outside the three regions is faded so that the regions stand out." }
        ]
    }
];

export const DESCRIPTIONS = {

    svi: {
        title: "Social Vulnerability Index (SVI)",
        paragraphs: [
            {
                heading: "Data Source",
                text: "Scores come from the CDC/ATSDR Social Vulnerability Index 2022,<sup>1</sup> which combines 16 measures from the 2018-2022 American Community Survey into four themes: socioeconomic status, household characteristics, racial and ethnic minority status, and housing type and transportation. This map uses CDC’s Colorado ranking, so a score of 0.80 means a tract is more vulnerable than 80% of Colorado tracts. All three regions are on the same scale and can be compared. Each tract’s popup also gives its rank within its region and among all mapped tracts, where 1 is the most vulnerable."
            },
            {
                heading: "Limitations",
                text: "Scores differ from the Denver Social Vulnerability Map, which ranks Denver tracts only against each other. Rural tracts are large and have few residents, so their estimates are less certain and can hide differences between towns. Grey tracts have too few residents for a score. The SVI describes areas, not individual people."
            }
        ]
    },

    transit: {
        title: "Transit",
        paragraphs: [
            {
                heading: "Data Source",
                text: "Routes, stops and zones come from the schedule files each operator publishes.<sup>2,3,4,5</sup> Trip counts add both directions together, on the busiest weekday, Saturday and Sunday of the current schedule."
            },
            {
                heading: "How often it runs",
                text: "Frequent routes have at least 120 weekday trips, about every 15 minutes all day. Regular routes have at least 30, about one an hour or better. Limited routes have fewer. From a distance, only the frequent bus routes in Metro Denver are drawn; the rest appear as you zoom in."
            },
            {
                heading: "Transit gaps",
                text: "A gap is a tract with a high SVI (above 0.8) and no regular or frequent route stopping in it or within a quarter mile. In a large rural tract, one stop counts for the whole tract, so many residents may still live far from it. Distance along streets, sidewalks and hours of service are not considered."
            },
            {
                heading: "On-demand transit",
                text: "Most rural service is a ride booked by phone, and some services need notice of a day or more. Dashed outlines show where riders can be picked up. On the Transit map, click any spot to list the services that pick up there, with their numbers. On other maps, click a census tract: its popup lists the services that reach it. Some services are limited to older adults, people with disabilities or medical trips, so check the popup."
            },
            {
                heading: "Limitations",
                text: "Services that publish no map data are missing, including Medicaid medical rides, veterans’ transportation and rides for clients of human service agencies. No general public service based in Crowley County was found. Mountain Valley Transit’s Antonito to Alamosa service is drawn along US 285 as an approximation; its other San Luis Valley routes were paused indefinitely in fall 2026."
            }
        ]
    },

    partners: {
        title: "Program Partner Sites",
        paragraphs: [
            {
                heading: "Data Source",
                text: "Sites named in The Schreiber Research Group’s workforce development program plan. Addresses for Denver Recovery Group and Creative Treatment Options are from SAMHSA,<sup>12</sup> and both are also in the SUD treatment layer. Fort Lyon’s information is from the Colorado Division of Housing.<sup>13</sup>"
            },
            {
                heading: "Limitations",
                text: "The plan does not say which clinics will host the pilot, so every listed Denver Recovery Group and Creative Treatment Options location in the three regions is shown. Confirm addresses with each organization."
            }
        ]
    },

    workforce: {
        title: "Employment and Workforce",
        paragraphs: [
            {
                heading: "Data Source",
                text: "Workforce centers and Division of Vocational Rehabilitation (DVR) offices are from official Colorado Department of Labor and Employment lists.<sup>6</sup> Job training providers are those on Colorado’s federal Eligible Training Provider List.<sup>7</sup> Nonprofit programs were gathered from each organization’s website. Recovery Friendly Workplaces are from the Colorado initiative’s list.<sup>14</sup> Individual Placement and Support (IPS) agencies are those on the Colorado Behavioral Health Administration’s list."
            },
            {
                heading: "Limitations",
                text: "There is no statewide list of nonprofit workforce programs, so that layer is not complete, and no programs are mapped outside Metro Denver. Call ahead to confirm hours. Recovery Friendly Workplaces may be certified or only pledged, and being listed does not mean they are hiring. Most IPS points are other offices of an IPS agency, where IPS itself may not be offered; the popup says which."
            }
        ]
    },

    schools: {
        title: "Schools",
        paragraphs: [
            {
                heading: "Data Source",
                text: "Public schools (2024-25) and private schools (2023-24) are from the National Center for Education Statistics.<sup>8</sup> Colleges and technical schools are from the federal IPEDS directory.<sup>9</sup> Adult education and GED programs are from the Colorado Department of Education.<sup>10</sup>"
            },
            {
                heading: "Limitations",
                text: "Fully online public schools are left out because they have no building to travel to. Recent openings and closures may be missing."
            }
        ]
    },

    health: {
        title: "Hospitals and Treatment",
        paragraphs: [
            {
                heading: "Data Source",
                text: "Hospitals are those licensed and active with the Colorado Department of Public Health and Environment,<sup>11</sup> plus the VA medical center in Aurora. Treatment facilities are from SAMHSA’s FindTreatment.gov.<sup>12</sup>"
            },
            {
                heading: "Limitations",
                text: "Treatment facilities are listed only if they respond to SAMHSA’s survey and publish an address. Fort Lyon is not in that source, so it appears only as a program partner site. Being on the map does not mean a facility has openings."
            }
        ]
    }
};

// Numbered in this order, to match the <sup> numbers above.
export const SOURCES = [
    {
        text: "Centers for Disease Control and Prevention / Agency for Toxic Substances and Disease Registry. Social Vulnerability Index 2022, Colorado.",
        url: "https://www.atsdr.cdc.gov/place-health/php/svi/index.html"
    },
    {
        text: "Regional Transportation District (RTD). GTFS schedule and FlexRide data.",
        url: "https://www.rtd-denver.com"
    },
    {
        text: "Colorado Department of Transportation. Bustang and Bustang Outrider GTFS.",
        url: "https://ridebustang.com"
    },
    {
        text: "Other operators’ GTFS feeds (Baca, Bent, Kiowa and Prowers counties, La Junta, The SLV Freedom Company, Via, Golden, CU Boulder, Adams County, Broomfield, Lakewood, Littleton), found through the Mobility Database.",
        url: "https://mobilitydatabase.org"
    },
    {
        text: "Mountain Valley Transit. San Luis Valley services and service alerts.",
        url: "https://mountainvalleytransit.com"
    },
    {
        text: "Colorado Department of Labor and Employment. Workforce centers and DVR offices.",
        url: "https://cdle.colorado.gov/jobs-training/workforce-centers"
    },
    {
        text: "U.S. Department of Labor. Training Provider Results, Colorado.",
        url: "https://www.trainingproviderresults.gov"
    },
    {
        text: "National Center for Education Statistics. EDGE school locations.",
        url: "https://nces.ed.gov/programs/edge/Geographic/SchoolLocations"
    },
    {
        text: "National Center for Education Statistics. IPEDS directory, 2024.",
        url: "https://nces.ed.gov/ipeds/"
    },
    {
        text: "Colorado Department of Education. Adult Education Initiatives.",
        url: "https://ed.cde.state.co.us/cdeadult"
    },
    {
        text: "Colorado Department of Public Health and Environment. Licensed health facilities, June 2026.",
        url: "https://cdphe.colorado.gov/health-facilities"
    },
    {
        text: "Substance Abuse and Mental Health Services Administration. FindTreatment.gov, November 2026.",
        url: "https://findtreatment.gov"
    },
    {
        text: "Colorado Division of Housing. Fort Lyon Supportive Residential Community.",
        url: "https://doh.colorado.gov/more-about-fort-lyon"
    },
    {
        text: "Colorado Recovery Friendly Workplace Initiative. Participating companies, November 2026.",
        url: "https://corecoveryfriendlyworkplace.org/participating-colorado-companies/"
    }
];
