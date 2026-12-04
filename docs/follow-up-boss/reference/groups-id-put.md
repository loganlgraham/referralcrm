Source: https://docs.followupboss.com/reference/groups-id-put

---
updatedAt: 2026-11-10T14:10:06.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /groups/:id

Update a group.

> 🚧 Accessibility Restrictions
>
> This is only accessible to admin accounts.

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
    "/groups/{id}": {
      "put": {
        "summary": "/groups/:id",
        "description": "Update a group.",
        "operationId": "groups-id-put",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "description": "The id of the group.",
            "schema": {
              "type": "string"
            },
            "required": true
          }
        ],
        "requestBody": {
          "content": {
            "application/json": {
              "schema": {
                "type": "object",
                "required": [
                  "name",
                  "users"
                ],
                "properties": {
                  "name": {
                    "type": "string",
                    "description": "The name of the group."
                  },
                  "distribution": {
                    "type": "string",
                    "description": "The distribution model to utilize. Lender groups cannot be set to `first-to-claim`.",
                    "default": "round-robin",
                    "enum": [
                      "first-to-claim",
                      "round-robin"
                    ]
                  },
                  "users": {
                    "type": "array",
                    "description": "An array of user IDs that will be members of this group.",
                    "items": {
                      "type": "integer",
                      "format": "int32"
                    }
                  },
                  "type": {
                    "type": "string",
                    "description": "`Agent` groups allow admins and agents and `Lender` groups allow lender role users.",
                    "default": "Agent",
                    "enum": [
                      "Agent",
                      "Lender"
                    ]
                  },
                  "claimWindow": {
                    "type": "integer",
                    "description": "Number of seconds to allow someone to claim a lead in a first-to-claim group before reassigning. The default is 30 minutes (1800 seconds) with a minimum of 1 minute and maximum of 30 minutes.",
                    "default": 1800,
                    "format": "int32"
                  },
                  "defaultGroupId": {
                    "type": "integer",
                    "description": "The ID of the group to assign unclaimed first-to-claim leads to after the claim window expires.",
                    "format": "int32"
                  },
                  "defaultPondId": {
                    "type": "integer",
                    "description": "The ID of the pond to assign unclaimed first-to-claim leads to after the claim window expires.",
                    "format": "int32"
                  },
                  "defaultUserId": {
                    "type": "integer",
                    "description": "The ID of the user to assign unclaimed first-to-claim leads to after the claim window expires.",
                    "format": "int32"
                  }
                }
              }
            }
          }
        },
        "responses": {
          "200": {
            "description": "200",
            "content": {
              "application/json": {
                "examples": {
                  "Result": {
                    "value": "{\n  \"id\": 63,\n  \"name\": \"Westside\",\n  \"type\": \"Agent\",\n  \"distribution\": \"round-robin\",\n  \"defaultUserId\": null,\n  \"defaultPondId\": null,\n  \"defaultGroupId\": null,\n  \"claimWindow\": 900,\n  \"nextRoundRobinUser\": 334,\n  \"isPrimary\": false,\n  \"users\": [\n    {\n      \"id\": 199,\n      \"name\": \"Daniel Corkill\",\n      \"firstName\": \"Daniel\",\n      \"lastName\": \"Corkill\",\n      \"role\": \"Broker\",\n      \"pauseLeadDistribution\": true\n    },\n    ...\n  ]\n}"
                  }
                }
              }
            }
          },
          "400": {
            "description": "400",
            "content": {
              "application/json": {
                "examples": {
                  "Result": {
                    "value": "{}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {}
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
