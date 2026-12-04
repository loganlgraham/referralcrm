Source: https://docs.followupboss.com/reference/idx-integration

---
updatedAt: 2026-11-10T14:09:00.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# IDX Integration

# Overview

Use the [Events API](events-post), not the [People API](people-post) to send all data from an IDX website to Follow Up Boss.

Make sure all these events are sent to Follow Up Boss:

* Registration
* Inquiry
* Saved Property
* Viewed Property
* Property Search
* Visited Open House
* Any other forms on the website that send data to Follow Up Boss

Additional items to note:

* Include the system field in all API calls to identify your system vs other lead providers.
* Set the source field to be the domain of the website without "[www](http://www).", e.g. mywebsite.com.
* Ensure the API key is secure and not exposed in the browser.
* All PPC data ("campaign" section) is included.
* Link to lead in your backend system if applicable (via the `sourceUrl` field).
