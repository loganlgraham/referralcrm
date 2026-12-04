Source: https://docs.followupboss.com/reference/searching

---
updatedAt: 2026-11-10T14:08:57.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# Searching

# Overview

When listing resources in a collection you can filter results by specifying search conditions as query parameters in the URL. For example, to search person by email address you can use this:

```http
GET /v1/people?email=john%40gmail.com
```

You can specify multiple search criteria and they will be combined using "AND" logic. For example, to find past clients that came from Zillow use this request:

```http
GET /v1/people?stage=Past%20Client&source=Zillow
```
