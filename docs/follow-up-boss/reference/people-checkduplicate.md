Source: https://docs.followupboss.com/reference/people-checkduplicate

---
updatedAt: 2026-11-10T14:09:07.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /people/checkDuplicate

Check whether a person exists in Follow Up Boss.

The `checkDuplicate` endpoint allows you to quickly verify that a particular person does not already exist in Follow Up Boss.  This call will tell you if a person exists or not, even if you do not have access to that person with the API key you're using for this API call.

If the person you're looking for already exists, the response will tell you whether they were found by the specified email address or phone number and which agent is currently the assigned agent for that person.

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
    "/people/checkDuplicate": {
      "get": {
        "summary": "/people/checkDuplicate",
        "description": "Check whether a person exists in Follow Up Boss.",
        "operationId": "people-checkduplicate",
        "parameters": [
          {
            "name": "email",
            "in": "query",
            "description": "The email address to search for.",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "phone",
            "in": "query",
            "description": "The phone number to search for.",
            "schema": {
              "type": "string"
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
                    "value": "{\n  \"found\": true,\n  \"matchedBy\": \"email\",\n  \"assignedTo\": \"Agent Smith\"\n}"
                  },
                  "OK (not found)": {
                    "value": "{\"found\": false}"
                  }
                },
                "schema": {
                  "oneOf": [
                    {
                      "type": "object",
                      "properties": {
                        "found": {
                          "type": "boolean",
                          "example": true,
                          "default": true
                        },
                        "matchedBy": {
                          "type": "string",
                          "example": "email"
                        },
                        "assignedTo": {
                          "type": "string",
                          "example": "Agent Smith"
                        }
                      }
                    },
                    {
                      "title": "OK (not found)",
                      "type": "object",
                      "properties": {
                        "found": {
                          "type": "boolean",
                          "example": false,
                          "default": true
                        }
                      }
                    }
                  ]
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
