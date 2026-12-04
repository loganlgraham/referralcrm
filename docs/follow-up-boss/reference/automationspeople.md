Source: https://docs.followupboss.com/reference/automationspeople

---
updatedAt: 2026-11-10T14:09:31.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /automationsPeople

Get a list of pairings of Automations and the People on which they have or will be run.

> 📘 This API endpoint is for customers with Automations 2.0 only

> 🚧 Restricted Access
>
> Automations 2.0 routes are restricted to registered systems only.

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
    "/automationsPeople": {
      "get": {
        "summary": "/automationsPeople",
        "description": "Get a list of pairings of Automations and the People on which they have or will be run.",
        "operationId": "automationspeople",
        "parameters": [
          {
            "name": "personId",
            "in": "query",
            "description": "ID of a Person (i.e. to view only pairings for that Person)",
            "schema": {
              "type": "integer",
              "format": "int32"
            }
          },
          {
            "name": "automationId",
            "in": "query",
            "description": "ID of an Automation (i.e. to view only pairings for that Automation)",
            "schema": {
              "type": "integer",
              "format": "int32"
            }
          },
          {
            "name": "status",
            "in": "query",
            "description": "Automation Status to filter by, i.e. one of \"Initial\", \"Running\", \"Paused\", or \"Completed\"",
            "schema": {
              "type": "string",
              "enum": [
                "\"Initial\"",
                "\"Running\"",
                "\"Paused\"",
                "\"Completed\""
              ]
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
                    "value": "{\n    \"_metadata\": {\n        \"collection\": \"automationsPeople\",\n        \"offset\": 0,\n        \"limit\": 10,\n        \"total\": 2,\n        \"next\": null,\n        \"nextLink\": null\n    },\n    \"automationsPeople\": [\n        {\n            \"id\": 2,\n            \"created\": \"2023-08-09T21:36:05Z\",\n            \"updated\": \"2023-08-09T21:36:05Z\",\n            \"createdById\": -1,\n            \"updatedById\": -1,\n            \"createdBy\": \"Follow Up Boss\",\n            \"updatedBy\": \"Follow Up Boss\",\n            \"personId\": 2,\n            \"automationId\": 1,\n            \"status\": \"Completed\",\n            \"automationName\": \"Test Automation\"\n        },\n        {\n            \"id\": 1,\n            \"created\": \"2023-08-09T21:36:03Z\",\n            \"updated\": \"2023-08-09T21:36:03Z\",\n            \"createdById\": -1,\n            \"updatedById\": -1,\n            \"createdBy\": \"Follow Up Boss\",\n            \"updatedBy\": \"Follow Up Boss\",\n            \"personId\": 1,\n            \"automationId\": 1,\n            \"status\": \"Completed\",\n            \"automationName\": \"Test Automation\"\n        }\n    ]\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "_metadata": {
                      "type": "object",
                      "properties": {
                        "collection": {
                          "type": "string",
                          "example": "automationsPeople"
                        },
                        "offset": {
                          "type": "integer",
                          "example": 0,
                          "default": 0
                        },
                        "limit": {
                          "type": "integer",
                          "example": 10,
                          "default": 0
                        },
                        "total": {
                          "type": "integer",
                          "example": 2,
                          "default": 0
                        },
                        "next": {},
                        "nextLink": {}
                      }
                    },
                    "automationsPeople": {
                      "type": "array",
                      "items": {
                        "type": "object",
                        "properties": {
                          "id": {
                            "type": "integer",
                            "example": 2,
                            "default": 0
                          },
                          "created": {
                            "type": "string",
                            "example": "2023-08-09T21:36:05Z"
                          },
                          "updated": {
                            "type": "string",
                            "example": "2023-08-09T21:36:05Z"
                          },
                          "createdById": {
                            "type": "integer",
                            "example": -1,
                            "default": 0
                          },
                          "updatedById": {
                            "type": "integer",
                            "example": -1,
                            "default": 0
                          },
                          "createdBy": {
                            "type": "string",
                            "example": "Follow Up Boss"
                          },
                          "updatedBy": {
                            "type": "string",
                            "example": "Follow Up Boss"
                          },
                          "personId": {
                            "type": "integer",
                            "example": 2,
                            "default": 0
                          },
                          "automationId": {
                            "type": "integer",
                            "example": 1,
                            "default": 0
                          },
                          "status": {
                            "type": "string",
                            "example": "Completed"
                          },
                          "automationName": {
                            "type": "string",
                            "example": "Test Automation"
                          }
                        }
                      }
                    }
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
