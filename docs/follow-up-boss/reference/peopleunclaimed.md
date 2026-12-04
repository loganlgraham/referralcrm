Source: https://docs.followupboss.com/reference/peopleunclaimed

---
updatedAt: 2026-11-10T14:09:08.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /people/unclaimed

Get unclaimed leads.

This endpoint lists leads which have not been claimed yet and can be claimed by the user whose API key you are using.  Unclaimed leads will be assigned to a fallback agent after a short amount of time (default is 15 minutes), so this list is usually empty.

[block:callout]
{
  "type": "info",
  "body": "If you want to see both regular and unclaimed leads, use [/people](https://docs.followupboss.com/reference/people-get) instead and specify `includeUnclaimed=true` as a query argument.",
  "title": "Getting All Leads"
}
[/block]

# OpenAPI definition

```json
{
  "openapi": "3.1.0",
  "info": {
    "title": "api-settings",
    "version": "1.0"
  },
  "servers": [
    {
      "url": "https://api.followupboss.com/v1"
    }
  ],
  "components": {
    "securitySchemes": {
      "sec0": {
        "type": "http",
        "scheme": "basic"
      }
    }
  },
  "security": [
    {
      "sec0": []
    }
  ],
  "paths": {
    "/people/unclaimed": {
      "get": {
        "summary": "/people/unclaimed",
        "description": "Get unclaimed leads.",
        "operationId": "peopleunclaimed",
        "parameters": [
          {
            "name": "limit",
            "in": "query",
            "description": "Number of results to return. (Max 100.)",
            "schema": {
              "type": "integer",
              "format": "int32",
              "default": 10
            }
          },
          {
            "name": "offset",
            "in": "query",
            "description": "Specifies the number of rows to skip before starting to return results.",
            "schema": {
              "type": "integer",
              "format": "int32",
              "default": 0
            }
          }
        ],
        "responses": {
          "200": {
            "description": "200",
            "content": {
              "application/json": {
                "examples": {
                  "Result": {
                    "value": "{\n  \"_metadata\": {\n    \"collection\": \"people\",\n    \"offset\": 0,\n    \"limit\": 10,\n    \"total\": 1,\n    \"next\": null,\n    \"nextLink\": null,\n  },\n  \"people\": [\n    {\n      \"id\": 47362,\n      \"created\": \"2021-04-23T15:22:29Z\",\n      \"name\": \"Toribio Sinaluisa\",\n      \"firstName\": \"Toribio\",\n      \"lastName\": \"Sinaluisa\",\n      \"source\": \"Zillow\",\n      \"sourceId\": 730,\n      \"delayed\": false,\n       \"picture\": {\n        \"small\": \"https://example.com/avatar.jpg\"\n      }\n      \"claimed\": true\n    },\n    {\n      \"id\": 47364,\n      \"created\": \"2021-04-23T15:24:26Z\",\n      \"name\": \"Itamar Llore\",\n      \"firstName\": \"Itamar\",\n      \"lastName\": \"Llore\",\n      \"source\": \"Zillow\",\n      \"sourceId\": 730,\n      \"delayed\": false,\n      \"picture\": null,\n      \"claimed\": false\n    }\n  ]\n}"
                  }
                }
              }
            }
          }
        }
      }
    }
  },
  "x-readme": {
    "headers": [],
    "explorer-enabled": true,
    "proxy-enabled": true
  },
  "x-readme-fauxas": true
}
```
