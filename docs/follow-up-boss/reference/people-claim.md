Source: https://docs.followupboss.com/reference/people-claim

---
updatedAt: 2026-11-10T14:09:09.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /people/claim

Claim a lead.

If a new lead was offered to you via First To Claim, you can use this endpoint to claim the lead. If you successfully claimed the lead you will get a `200 OK` response with full details about the lead.  If claiming failed, typically because the lead has already been claimed by someone else, you will get a `409 Conflict` response.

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
    "/people/claim": {
      "post": {
        "summary": "/people/claim",
        "description": "Claim a lead.",
        "operationId": "people-claim",
        "parameters": [
          {
            "name": "personId",
            "in": "path",
            "description": "Include the person ID of the lead you want to claim either like this or in the POST body",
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
                    "description": "Include the person ID of the lead you want to claim either like this or as part of the path itself.",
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
                    "value": "{\n  \"id\": 31227,\n  \"created\": \"2017-07-17T14:29:40Z\",\n  \"updated\": \"2017-07-17T14:45:44Z\",\n  \"createdVia\": \"API\",\n  \"lastActivity\": \"2017-07-17T14:45:47Z\",\n  \"name\": \"Sergio Pared\",\n  \"firstName\": \"Sergio\",\n  \"lastName\": \"Pared\",\n  \"stage\": \"Sphere\",\n  \"stageId\": 10,\n  \"source\": \"Zillow\",\n  \"sourceUrl\": \"https://example.com/lead/123\",\n  \"contacted\": 0,\n  \"price\": 15000,\n  \"assignedLenderId\": null,\n  \"assignedLenderName\": null,\n  \"assignedUserId\": 15,\n  \"assignedTo\": \"Agent Smith\",\n  \"tags\": [\n    \"60652\",\n    \"Chicago\"\n  ],\n  \"emails\": [\n    {\n      \"value\": \"sergio.pared@example.com\",\n      \"type\": \"home\",\n      \"isPrimary\": 1\n    }\n  ],\n  \"phones\": [\n    {\n      \"value\": \"(929) 555-2938\",\n      \"type\": \"home\",\n      \"status\": \"valid\",\n      \"isPrimary\": 1\n    }\n  ],\n  \"addresses\": [\n    {\n      \"type\": \"work\",\n      \"street\": \"850 West Eastman\",\n      \"city\": \"Chicago\",\n      \"state\": \"IL\",\n      \"code\": \"60642\",\n      \"country\": \"United States\"\n    }\n  ],\n  \"picture\": {\n    \"small\": \"https://example.com/avatar/123.jpg\"\n  }\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "id": {
                      "type": "integer",
                      "example": 31227,
                      "default": 0
                    },
                    "created": {
                      "type": "string",
                      "example": "2017-07-17T14:29:40Z"
                    },
                    "updated": {
                      "type": "string",
                      "example": "2017-07-17T14:45:44Z"
                    },
                    "createdVia": {
                      "type": "string",
                      "example": "API"
                    },
                    "lastActivity": {
                      "type": "string",
                      "example": "2017-07-17T14:45:47Z"
                    },
                    "name": {
                      "type": "string",
                      "example": "Sergio Pared"
                    },
                    "firstName": {
                      "type": "string",
                      "example": "Sergio"
                    },
                    "lastName": {
                      "type": "string",
                      "example": "Pared"
                    },
                    "stage": {
                      "type": "string",
                      "example": "Sphere"
                    },
                    "stageId": {
                      "type": "integer",
                      "example": 10,
                      "default": 0
                    },
                    "source": {
                      "type": "string",
                      "example": "Zillow"
                    },
                    "sourceUrl": {
                      "type": "string",
                      "example": "https://example.com/lead/123"
                    },
                    "contacted": {
                      "type": "integer",
                      "example": 0,
                      "default": 0
                    },
                    "price": {
                      "type": "integer",
                      "example": 15000,
                      "default": 0
                    },
                    "assignedLenderId": {},
                    "assignedLenderName": {},
                    "assignedUserId": {
                      "type": "integer",
                      "example": 15,
                      "default": 0
                    },
                    "assignedTo": {
                      "type": "string",
                      "example": "Agent Smith"
                    },
                    "tags": {
                      "type": "array",
                      "items": {
                        "type": "string",
                        "example": "60652"
                      }
                    },
                    "emails": {
                      "type": "array",
                      "items": {
                        "type": "object",
                        "properties": {
                          "value": {
                            "type": "string",
                            "example": "sergio.pared@example.com"
                          },
                          "type": {
                            "type": "string",
                            "example": "home"
                          },
                          "isPrimary": {
                            "type": "integer",
                            "example": 1,
                            "default": 0
                          }
                        }
                      }
                    },
                    "phones": {
                      "type": "array",
                      "items": {
                        "type": "object",
                        "properties": {
                          "value": {
                            "type": "string",
                            "example": "(929) 555-2938"
                          },
                          "type": {
                            "type": "string",
                            "example": "home"
                          },
                          "status": {
                            "type": "string",
                            "example": "valid"
                          },
                          "isPrimary": {
                            "type": "integer",
                            "example": 1,
                            "default": 0
                          }
                        }
                      }
                    },
                    "addresses": {
                      "type": "array",
                      "items": {
                        "type": "object",
                        "properties": {
                          "type": {
                            "type": "string",
                            "example": "work"
                          },
                          "street": {
                            "type": "string",
                            "example": "850 West Eastman"
                          },
                          "city": {
                            "type": "string",
                            "example": "Chicago"
                          },
                          "state": {
                            "type": "string",
                            "example": "IL"
                          },
                          "code": {
                            "type": "string",
                            "example": "60642"
                          },
                          "country": {
                            "type": "string",
                            "example": "United States"
                          }
                        }
                      }
                    },
                    "picture": {
                      "type": "object",
                      "properties": {
                        "small": {
                          "type": "string",
                          "example": "https://example.com/avatar/123.jpg"
                        }
                      }
                    }
                  }
                }
              }
            }
          },
          "409": {
            "description": "409",
            "content": {
              "application/json": {
                "examples": {
                  "Result": {
                    "value": "{\n  \"id\": 31227,\n  \"created\": \"2017-07-17T14:29:40Z\",\n  \"name\": \"Sergio Pared\",\n  \"firstName\": \"Sergio\",\n  \"lastName\": \"Pared\",\n  \"source\": \"Zillow\",\n  \"sourceId\": 99,\n  \"picture\": {\n    \"small\": \"https://example.com/avatar/123.jpg\"\n  },\n  \"claimed\": true\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "id": {
                      "type": "integer",
                      "example": 31227,
                      "default": 0
                    },
                    "created": {
                      "type": "string",
                      "example": "2017-07-17T14:29:40Z"
                    },
                    "name": {
                      "type": "string",
                      "example": "Sergio Pared"
                    },
                    "firstName": {
                      "type": "string",
                      "example": "Sergio"
                    },
                    "lastName": {
                      "type": "string",
                      "example": "Pared"
                    },
                    "source": {
                      "type": "string",
                      "example": "Zillow"
                    },
                    "sourceId": {
                      "type": "integer",
                      "example": 99,
                      "default": 0
                    },
                    "picture": {
                      "type": "object",
                      "properties": {
                        "small": {
                          "type": "string",
                          "example": "https://example.com/avatar/123.jpg"
                        }
                      }
                    },
                    "claimed": {
                      "type": "boolean",
                      "example": true,
                      "default": true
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
