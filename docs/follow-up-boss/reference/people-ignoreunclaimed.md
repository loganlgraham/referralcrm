Source: https://docs.followupboss.com/reference/people-ignoreunclaimed

---
updatedAt: 2026-11-10T14:09:09.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /people/ignoreUnclaimed

Ignore a lead.

This endpoint is used to confirm that the user received a First To Claim offer, but chose not to claim the lead.

This endpoint will return `204 No Content` if ignoring the lead claim was successful and a `404 Not Found` if there is no person found that can be unclaimed.  Currently ignoring a claim doesn't do anything other than log when the user ignored the First To Claim offer.  (This helps us measure reliability of the First To Claim process.)

Ignored unclaimed leads will still be returned along with any other unclaimed leads.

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
    "/people/ignoreUnclaimed": {
      "post": {
        "summary": "/people/ignoreUnclaimed",
        "description": "Ignore a lead.",
        "operationId": "people-ignoreunclaimed",
        "parameters": [
          {
            "name": "personId",
            "in": "path",
            "description": "Include the person ID of the lead you want to ignore either like this or in the POST body.",
            "schema": {
              "type": "integer",
              "format": "int32"
            },
            "required": true
          }
        ],
        "requestBody": {
          "content": {
            "application/json": {
              "schema": {
                "type": "object",
                "properties": {
                  "personId": {
                    "type": "integer",
                    "description": "Include the person ID of the lead you want to ignore either like this or as part of the path.",
                    "format": "int32"
                  }
                }
              }
            }
          }
        },
        "responses": {
          "204": {
            "description": "204",
            "content": {
              "application/json": {
                "examples": {
                  "Result": {
                    "value": ""
                  }
                }
              }
            }
          },
          "404": {
            "description": "404",
            "content": {
              "application/json": {
                "examples": {
                  "Result": {
                    "value": "{\n  \"errorMessage\": \"Requested resource was not found.\"\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "errorMessage": {
                      "type": "string",
                      "example": "Requested resource was not found."
                    }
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
